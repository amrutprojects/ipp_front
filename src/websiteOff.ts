/*
 * The built files while the CMS, and with it the website, is switched off (src/cmsEnabled.ts; used by vite.config.ts).
 *
 * landing.html is then this small page, which opens the staff login: for someone who opens its address, and for a server
 * that serves it at "/". It is written, not left out, so that publishing the build also replaces an earlier landing.html.
 */
export const TO_LOGIN_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="no-referrer" />
    <meta name="robots" content="noindex" />
    <meta http-equiv="refresh" content="0; url=/manage/login" />
    <title>3 MONTH INTERNSHIP PLACEMENT PROGRAM</title>
    <script>
      location.replace('/manage/login');
    </script>
  </head>
  <body>
    <a href="/manage/login">Staff login</a>
  </body>
</html>
`;

/* The script of index.html that sends "/" to /landing.html, with the comment above it. */
const TO_LANDING = /[ \t]*<!--(?:(?!-->)[^])*-->\s*<script>(?:(?!<\/script>)[^])*'\/landing\.html'(?:(?!<\/script>)[^])*<\/script>\r?\n/;

/* index.html without that script: "/" is then the portal's own, which opens the staff login (App.tsx). */
export function withoutLandingRedirect(indexHtml: string): string {
  if (!TO_LANDING.test(indexHtml)) throw new Error('VITE_CMS_ENABLED=false: the redirect to /landing.html was not found in index.html');
  return indexHtml.replace(TO_LANDING, '');
}
