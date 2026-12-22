import { faqStructuredData, type LandingQuestion } from "./landing-faq";
import { BREWBOT_ALTERNATE_DOWNLOAD_LINKS, BREWBOT_DOWNLOAD_LINKS, BREWBOT_LINKS } from "./landing-links";

export const BREWBOT_SITE_URL = "https://openbot.run/";
export const BREWBOT_SITE_TITLE = "BrewBot: Run a team of AI agents on your computer";
export const BREWBOT_SITE_DESCRIPTION =
  "A free desktop app that runs AI agents as a team on your own computer, with the ChatGPT, Claude, Gemini or Grok plan you already pay for, or your own model.";
const BREWBOT_SOCIAL_IMAGE_URL = `${BREWBOT_SITE_URL}openbot-social.png`;
export const BREWBOT_X_HANDLE = "@OpenBot_";
const BREWBOT_X_URL = "https://x.com/OpenBot_";
const BREWBOT_REPOSITORY_URL = "https://github.com/openbot-hub/openbot";
const BREWBOT_PRODUCT_HUNT_URL = "https://www.producthunt.com/products/openbot-3";
const BREWBOT_LICENSE_URL = "https://polyformproject.org/licenses/noncommercial/1.0.0/";
const BREWBOT_ORGANIZATION_ID = `${BREWBOT_SITE_URL}#organization`;
const BREWBOT_WEBSITE_ID = `${BREWBOT_SITE_URL}#website`;
const BREWBOT_APPLICATION_ID = `${BREWBOT_SITE_URL}#app`;
export const BREWBOT_LOGO_URL = `${BREWBOT_SITE_URL}icon-512x512.png`;
const BREWBOT_SOCIAL_IMAGE_ALT = "Meet BrewBot on a dark grid background";

const BREWBOT_SOCIAL_IMAGE_META = [
  { property: "og:image", content: BREWBOT_SOCIAL_IMAGE_URL },
  { property: "og:image:type", content: "image/png" },
  { property: "og:image:width", content: "1600" },
  { property: "og:image:height", content: "900" },
  { property: "og:image:alt", content: BREWBOT_SOCIAL_IMAGE_ALT },
] as const;

export const BREWBOT_SOCIAL_IMAGE_TAGS = {
  openGraph: BREWBOT_SOCIAL_IMAGE_META,
  twitter: [
    { name: "twitter:image", content: BREWBOT_SOCIAL_IMAGE_URL },
    { name: "twitter:image:alt", content: BREWBOT_SOCIAL_IMAGE_ALT },
  ],
} as const;

export interface PageSocialImage {
  path: string;
  alt: string;
  type?: "image/jpeg" | "image/png";
  width?: number;
  height?: number;
}

export const BREWBOT_LEGAL_SOCIAL_IMAGE: PageSocialImage = {
  path: "/social/legal.jpg",
  alt: "Plain terms. No surprises. BrewBot agents beside a paper map",
};

export function pageSocialImageMeta(image: PageSocialImage, siteUrl: string) {
  const url = new URL(image.path, siteUrl).toString();
  return {
    openGraph: [
      { property: "og:image", content: url },
      { property: "og:image:type", content: image.type ?? "image/jpeg" },
      { property: "og:image:width", content: String(image.width ?? 1600) },
      { property: "og:image:height", content: String(image.height ?? 900) },
      { property: "og:image:alt", content: image.alt },
    ],
    twitter: [
      { name: "twitter:image", content: url },
      { name: "twitter:image:alt", content: image.alt },
    ],
  } as const;
}

const BREWBOT_PRODUCTION_HOSTS = new Set(["openbot.run", "api.openbot.run"]);

export function siteUrlForPage(pageUrl: URL): string {
  return BREWBOT_PRODUCTION_HOSTS.has(pageUrl.hostname) ? BREWBOT_SITE_URL : `${pageUrl.origin}/`;
}

export interface BrewBotApplicationFacts {
  version: string;
  screenshot: string;
}

export function brewBotSoftwareApplication(facts: BrewBotApplicationFacts) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": BREWBOT_APPLICATION_ID,
    name: "BrewBot",
    url: BREWBOT_SITE_URL,
    image: BREWBOT_SOCIAL_IMAGE_URL,
    description: BREWBOT_SITE_DESCRIPTION,
    applicationCategory: "DeveloperApplication",
    applicationSubCategory: "AI agent app",
    operatingSystem: [
      "macOS 13 or later (Apple silicon or Intel)",
      "Windows 10 or later (x64)",
      "Linux (x64 or arm64)",
    ],
    downloadUrl: [
      BREWBOT_DOWNLOAD_LINKS.macos,
      BREWBOT_ALTERNATE_DOWNLOAD_LINKS.macos,
      BREWBOT_DOWNLOAD_LINKS.windows,
      BREWBOT_DOWNLOAD_LINKS.linux,
      BREWBOT_ALTERNATE_DOWNLOAD_LINKS.linux,
    ].map((path) => new URL(path, BREWBOT_SITE_URL).toString()),
    featureList: [
      "Runs Codex, Claude Code, Gemini (Antigravity), Grok and OpenCode agents",
      "Uses your ChatGPT, Claude, Google AI Pro or Ultra, or Grok plan",
      "Any OpenAI-compatible model server, also one on your own computer",
      "Agents that work as a team and keep their workspace and history",
      "Chats, files and workspaces stay on your computer",
      "iPhone and Android apps that connect to your own computer",
      "Free for noncommercial use",
    ],
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    softwareVersion: facts.version,
    screenshot: facts.screenshot,
    license: BREWBOT_LICENSE_URL,
    publisher: { "@id": BREWBOT_ORGANIZATION_ID },
    sameAs: [BREWBOT_REPOSITORY_URL, BREWBOT_PRODUCT_HUNT_URL],
  } as const;
}

export type BrewBotSoftwareApplication = ReturnType<typeof brewBotSoftwareApplication>;

const BREWBOT_ORGANIZATION = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": BREWBOT_ORGANIZATION_ID,
  name: "BrewBot",
  url: BREWBOT_SITE_URL,
  logo: BREWBOT_LOGO_URL,
  sameAs: [
    BREWBOT_REPOSITORY_URL,
    BREWBOT_X_URL,
    BREWBOT_LINKS.threads,
    BREWBOT_LINKS.linkedin,
    BREWBOT_LINKS.reddit,
    BREWBOT_LINKS.instagram,
    BREWBOT_LINKS.tiktok,
    BREWBOT_LINKS.facebook,
    BREWBOT_PRODUCT_HUNT_URL,
  ],
} as const;

const BREWBOT_WEBSITE = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": BREWBOT_WEBSITE_ID,
  name: "BrewBot",
  url: BREWBOT_SITE_URL,
  publisher: { "@id": BREWBOT_ORGANIZATION_ID },
} as const;

export const BREWBOT_SECURITY_HEADERS = {
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
} as const;

export function brewBotRootHead(interLatinFont: string) {
  return {
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: BREWBOT_SITE_TITLE },
      { name: "description", content: BREWBOT_SITE_DESCRIPTION },
      { name: "application-name", content: "BrewBot" },
      { name: "color-scheme", content: "dark" },
      { name: "theme-color", content: "#1a1a1a" },
    ],
    links: [
      {
        rel: "preload",
        as: "font" as const,
        type: "font/woff2",
        href: interLatinFont,
        crossorigin: "anonymous" as const,
      },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "icon", href: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "manifest", href: "/site.webmanifest" },
    ],
  };
}

const BREWBOT_HOME_SOCIAL_IMAGE: PageSocialImage = {
  path: "/social/home.jpg",
  alt: "Models come and go. Your team stays. BrewBot agents on a paper planet",
};

export interface HomePageHead {
  title: string;
  description: string;
  questions: readonly LandingQuestion[];
  path: string;
  openGraphLocale: string;
  alternates: readonly { hreflang: string; path: string }[];
}

export function brewBotHomeHead(application: BrewBotSoftwareApplication, siteUrl: string, page: HomePageHead) {
  const image = pageSocialImageMeta(BREWBOT_HOME_SOCIAL_IMAGE, siteUrl);
  const url = new URL(page.path, BREWBOT_SITE_URL).toString();
  const [fallback] = page.alternates;
  return {
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { "script:ld+json": application },
      { "script:ld+json": BREWBOT_ORGANIZATION },
      { "script:ld+json": BREWBOT_WEBSITE },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "BrewBot" },
      { property: "og:locale", content: page.openGraphLocale },
      { property: "og:url", content: url },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      ...image.openGraph,
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: BREWBOT_X_HANDLE },
      { name: "twitter:title", content: page.title },
      { name: "twitter:description", content: page.description },
      ...image.twitter,
      { "script:ld+json": faqStructuredData(page.questions) },
    ],
    links: [
      { rel: "canonical", href: url },
      ...page.alternates.map((alternate) => ({
        rel: "alternate",
        hreflang: alternate.hreflang,
        href: new URL(alternate.path, BREWBOT_SITE_URL).toString(),
      })),
      ...(fallback
        ? [{ rel: "alternate", hreflang: "x-default", href: new URL(fallback.path, BREWBOT_SITE_URL).toString() }]
        : []),
    ],
  };
}
