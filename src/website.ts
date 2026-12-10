/* Opens the website (public/landing.html, its content from Manage → CMS): a full page load, as it is not part of this app. */
export function openWebsite(): void {
  window.location.replace('/landing.html');
}
