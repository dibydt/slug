export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const targetUrl = `https://invites.devtem.org${url.pathname}${url.search}`;
    const response = await fetch(targetUrl, { headers: request.headers });

    // ── Bot detection ────────────────────────────────────────────────────────
    const ua = request.headers.get("user-agent") || "";
    const isBot = /whatsapp|telegrambot|facebookexternalhit|twitterbot|slackbot|linkedinbot|discordbot|pinterest/i.test(ua);
    if (!isBot) return response;

    // ── Only handle /e/ routes ──────────────────────────────────────────────
    if (!url.pathname.startsWith("/e/")) return response;

    const slug = url.pathname.replace("/e/", "").split("?")[0];
    if (!slug) return response;

    // ── Supabase config ──────────────────────────────────────────────────────
    const SUPABASE_URL = "https://ostmbucbsptftvbwhmjc.supabase.co";
    const SUPABASE_KEY = "sb_publishable_0eJBR0X5fmU1FTyu346etQ_6syHbiCo";
    const headers = {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
    };

    // ── Helper to inject meta tags ──────────────────────────────────────────
    function injectMeta(html, tag, value) {
      const safe = String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

      if (tag === "title") {
        return html.replace(/<title>[^<]*<\/title>/i, `<title>${safe}</title>`);
      }

      const attr = tag.startsWith("twitter:") ? `name="${tag}"` : `property="${tag}"`;
      const regex = new RegExp(`<meta ${attr} content="[^"]*"\\s*/?>`, "i");
      const newTag = `<meta ${attr} content="${safe}">`;

      if (regex.test(html)) {
        return html.replace(regex, newTag);
      } else {
        return html.replace("</head>", `  ${newTag}\n</head>`);
      }
    }

    try {
      // ── Fetch event from Supabase ──────────────────────────────────────────
      const eventRes = await fetch(
        `${SUPABASE_URL}/rest/v1/events?slug=eq.${slug}&select=*`,
        { headers }
      );
      const events = await eventRes.json();

      if (!events || events.length === 0) return response;

      const event = events[0];

      // ── Build Open Graph values ────────────────────────────────────────────
      const title = `${event.title} — You're Invited`;
      const description = event.story
        ? event.story.slice(0, 160).replace(/\n/g, " ")
        : `You're invited to ${event.title}`;

      const image = event.cover_image_url || "https://invites.devtem.org/assets/img/logo.png";
      const pageUrl = `https://invites.devtem.org/e/${slug}`;
      const eventDate = event.event_date
        ? new Date(event.event_date).toLocaleString(undefined, {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })
        : "";

      // Add venue to description if available
      let fullDescription = description;
      if (event.venue) {
        fullDescription += ` at ${event.venue}`;
      }
      if (eventDate) {
        fullDescription += ` on ${eventDate}`;
      }

      // ── Inject meta tags into HTML ─────────────────────────────────────────
      let html = await response.text();

      html = injectMeta(html, "title", title);
      html = injectMeta(html, "og:title", title);
      html = injectMeta(html, "og:description", fullDescription);
      html = injectMeta(html, "og:image", image);
      html = injectMeta(html, "og:image:width", "1200");
      html = injectMeta(html, "og:image:height", "630");
      html = injectMeta(html, "og:url", pageUrl);
      html = injectMeta(html, "og:type", "event");
      html = injectMeta(html, "og:site_name", "D Invites");
      html = injectMeta(html, "twitter:card", "summary_large_image");
      html = injectMeta(html, "twitter:title", title);
      html = injectMeta(html, "twitter:description", fullDescription);
      html = injectMeta(html, "twitter:image", image);

      // ── Return modified response ──────────────────────────────────────────
      const newHeaders = new Headers(response.headers);
      newHeaders.delete("content-length");
      newHeaders.delete("content-encoding");
      newHeaders.set("content-type", "text/html; charset=utf-8");

      return new Response(html, {
        status: response.status,
        headers: newHeaders,
      });
    } catch (err) {
      console.error("Event OG error:", err);
      return response;
    }
  },
};
