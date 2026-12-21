export const socialLinks = [
  {
    name: 'Instagram',
    url: import.meta.env.PUBLIC_INSTAGRAM_URL?.trim(),
    iconPath: 'M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2Zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4h-9ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm5.4-3.7a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z',
  },
  {
    name: 'Facebook',
    url: import.meta.env.PUBLIC_FACEBOOK_URL?.trim(),
    iconPath: 'M14 22v-9h3l.5-3.5H14V7.3c0-1 .3-1.8 1.8-1.8h1.9V2.4c-.9-.2-1.8-.3-2.8-.3-2.9 0-4.9 1.7-4.9 4.9v2.5H7v3.5h3v9h4Z',
  },
].filter(({ url }) => Boolean(url));
function inquiryUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' || (url.protocol === 'mailto:' && url.pathname)) return url.href;
  } catch {
    return undefined;
  }
}
export const exclusiveUseUrl = inquiryUrl(import.meta.env.PUBLIC_EXCLUSIVE_USE_URL);
