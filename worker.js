export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const targetUrl = `https://invites.devtem.org${url.pathname}${url.search}`;
    const response = await fetch(targetUrl, { headers: request.headers });

    // ── Bot detection ────────────────────────────────────────────────────────
    const ua = request.headers.get("user-agent") || "";
    const isBot = /whatsapp|telegrambot|facebookexternalhit|twitterbot|slackbot|linkedinbot|discordbot|pinterest/i.test(ua);
    if (!isBot) return response;

    // Only act on the guest invite page
    if (url.pathname !== '/e/' || !url.searchParams.has('slug')) return response;

    // ── Helpers ──────────────────────────────────────────────────────────────
    const BASE = `https://ostmbucbsptftvbwhmjc.supabase.co/rest/v1`;
    const API_KEY = "sb_publishable_0eJBR0X5fmU1FTyu346etQ_6syHbiCo"; // anon key is fine — RLS allows public read of active events

    const headers = {
      apikey: API_KEY,
      Authorization: `Bearer ${API_KEY}`,
    };

    function injectMeta(html, tag, value) {
      const safe = value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      if (tag === 'title') {
        return html.replace(/<title>[^<]*<\/title>/i, `<title>${safe}</title>`);
      }
      const attr = tag.startsWith('twitter:') ? `name="${tag}"` : `property="${tag}"`;
      const regex = new RegExp(`<meta ${attr} content="[^"]*"\\s*/?>`, 'i');
      const newTag = `<meta ${attr} content="${safe}">`;
      if (regex.test(html)) {
        return html.replace(regex, newTag);
      } else {
        return html.replace('</head>', `  ${newTag}\n</head>`);
      }
    }

    function injectLink(html, rel, href) {
      const regex = new RegExp(`<link rel="${rel}" href="[^"]*"\\s*/?>`, 'i');
      const newTag = `<link rel="${rel}" href="${href}">`;
      return regex.test(html) ? html.replace(regex, newTag) : html.replace('</head>', `  ${newTag}\n</head>`);
    }

    const slug = url.searchParams.get('slug');

    try {
      const evRes = await fetch(`${BASE}/events?slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&select=*`, { headers });
      const events = await evRes.json();
      if (!events?.length) return response;
      const ev = events[0];

      const TYPE_LABELS = {
        wedding: 'Wedding', birthday: 'Birthday', baby_shower: 'Baby Shower',
        anniversary: 'Anniversary', graduation: 'Graduation', general: 'Celebration',
      };

      const title = `${ev.title} — You're Invited`;
      const desc = [
        ev.story?.slice(0, 130).replace(/\n/g, ' '),
        ev.venue ? `at ${ev.venue}` : '',
        ev.event_date ? new Date(ev.event_date).toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric' }) : '',
      ].filter(Boolean).join(' · ') || `You're invited to ${ev.title}. View details and RSVP.`;

      const image = ev.cover_image_url || 'https://invites.devtem.org/assets/img/logo.png';
      const pageUrl = `https://invites.devtem.org/e/?slug=${ev.slug}`;

      let html = await response.text();
      html = injectMeta(html, 'title', title);
      html = injectMeta(html, 'og:title', title);
      html = injectMeta(html, 'og:description', desc);
      html = injectMeta(html, 'og:image', image);
      html = injectMeta(html, 'og:image:width', '1200');
      html = injectMeta(html, 'og:image:height', '630');
      html = injectMeta(html, 'og:url', pageUrl);
      html = injectMeta(html, 'og:type', 'website');
      html = injectMeta(html, 'og:site_name', 'D Invites');
      html = injectMeta(html, 'twitter:card', 'summary_large_image');
      html = injectMeta(html, 'twitter:title', title);
      html = injectMeta(html, 'twitter:description', desc);
      html = injectMeta(html, 'twitter:image', image);
      html = injectLink(html, 'canonical', pageUrl);

      // Replace the fallback JSON-LD WebSite block with a real Event block
      const eventJsonLd = {
        "@context": "https://schema.org",
        "@type": "Event",
        "name": ev.title,
        "description": ev.story || "",
        "startDate": ev.event_date || "",
        "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
        "location": {
          "@type": "Place",
          "name": ev.venue || "",
          "address": ev.venue || "",
        },
        "image": image,
        "url": pageUrl,
        "organizer": { "@type": "Organization", "name": "D Invites", "url": "https://invites.devtem.org" },
      };
      html = html.replace(
        /<script type="application\/ld\+json">\s*\{\s*"@context": "https:\/\/schema\.org",\s*"@type": "WebSite"[\s\S]*?<\/script>/,
        `<script type="application/ld+json">${JSON.stringify(eventJsonLd)}</script>`
      );

      const newHeaders = new Headers(response.headers);
      newHeaders.delete('content-length');
      newHeaders.delete('content-encoding');
      newHeaders.set('content-type', 'text/html; charset=utf-8');
      return new Response(html, { status: response.status, headers: newHeaders });

    } catch (err) {
      console.error('Event OG error:', err);
      return response;
    }
  },
};



