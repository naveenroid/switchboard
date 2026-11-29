// What Switchboard looks for in a website's code. Each detector turns a common
// website feature into a switch with a plain-language name, and says where in
// the markup a data-flag attribute should go so the switch can hide it.

export type Detector = {
  key: string;
  title: string;
  description: string;
  area: string;
  color: string;
  /** Line-level signals and how strongly each one suggests the feature. */
  patterns: { re: RegExp; weight: number }[];
  /** File paths that make a hit more likely to be the real thing. */
  fileHint?: RegExp;
  /** How much a matching file path adds to the score (default 4). */
  fileHintWeight?: number;
  /** The file must also contain this somewhere (e.g. a popup needs a timer). */
  requireInFile?: RegExp;
  /** Words in a nearby comment that name the section, e.g. {/* Newsletter Section *\/}. */
  section?: RegExp;
  /** Elements the flag can be attached to, most specific first. */
  tags: string[];
  /** How to find the element: the nearest one above the hit, or the root a component renders. */
  anchor?: "nearest" | "component-root";
  /** How many places (in different files) the switch may control. */
  maxAnchors: number;
  /** Lines above the hit to search for an element. */
  window?: number;
  /** A sign of the feature in the live page's HTML. */
  live?: RegExp;
  /** Pre-selected in the wizard when found with good confidence. */
  recommended: boolean;
};

export const DETECTORS: Detector[] = [
  {
    key: "whatsapp_button",
    title: "WhatsApp button",
    description: "The WhatsApp chat button, so visitors can message you directly.",
    area: "Contact",
    color: "#30A46C",
    patterns: [
      { re: /wa\.me\/|api\.whatsapp\.com/i, weight: 5 },
      { re: /whatsapp/i, weight: 2 },
    ],
    fileHint: /float|whatsapp|chat|fab/i,
    section: /whatsapp/i,
    tags: ["a", "button", "div"],
    maxAnchors: 1,
    live: /wa\.me|whatsapp/i,
    recommended: true,
  },
  {
    key: "inquiry_form",
    title: "Inquiry form",
    description: "The inquiry / enquiry form where visitors leave their details.",
    area: "Leads",
    color: "#3E63DD",
    patterns: [
      { re: /inquir|enquir/i, weight: 3 },
      { re: /get in touch|request (a )?(call|callback|quote|info)/i, weight: 2 },
    ],
    requireInFile: /<form\b/i,
    fileHint: /home|index|landing/i,
    fileHintWeight: 12,
    section: /inquir|enquir/i,
    tags: ["section", "form", "div"],
    maxAnchors: 1,
    window: 40,
    live: /inquir|enquir/i,
    recommended: true,
  },
  {
    key: "newsletter_signup",
    title: "Newsletter signup",
    description: "The newsletter / subscribe box that collects visitors' email addresses.",
    area: "Leads",
    color: "#3E63DD",
    patterns: [
      { re: /newsletter/i, weight: 4 },
      { re: /\bsubscribe\b/i, weight: 2 },
    ],
    section: /newsletter|subscribe/i,
    tags: ["form", "section", "div"],
    maxAnchors: 1,
    window: 40,
    live: /newsletter|subscribe/i,
    recommended: true,
  },
  {
    key: "visitor_popup",
    title: "Visitor popup",
    description: "The popup that appears for visitors after a short delay.",
    area: "Leads",
    color: "#3E63DD",
    patterns: [{ re: /popup|pop-up|modal/i, weight: 2 }],
    fileHint: /popup|modal|dialog/i,
    requireInFile: /setTimeout|delay/i,
    tags: ["div", "section", "dialog"],
    anchor: "component-root",
    maxAnchors: 1,
    recommended: true,
  },
  {
    key: "show_prices",
    title: "Show prices",
    description: "Prices on listings and product pages. Turn off to hide them, e.g. while prices are changing.",
    area: "Listings",
    color: "#E5484D",
    patterns: [
      { re: /\{[^}]*\bprice\b/i, weight: 4 },
      { re: /₹|Rs\.\s?\d|INR\s?\d/, weight: 2 },
    ],
    fileHint: /card|listing|product|property|detail|pricing/i,
    section: /\bprice\b/i,
    tags: ["span", "p", "strong", "div"],
    maxAnchors: 3,
    window: 10,
    live: /₹|price/i,
    recommended: true,
  },
  {
    key: "testimonials",
    title: "Testimonials",
    description: "Customer reviews and testimonials.",
    area: "Content",
    color: "#8E4EC6",
    patterns: [{ re: /testimonial/i, weight: 4 }],
    section: /testimonial|review/i,
    tags: ["section", "div"],
    maxAnchors: 1,
    window: 30,
    live: /testimonial/i,
    recommended: true,
  },
  {
    key: "map_embed",
    title: "Location map",
    description: "The embedded Google map with your location.",
    area: "Contact",
    color: "#30A46C",
    patterns: [{ re: /google\.com\/maps|maps\.google|maps\.googleapis|mapUrl|map_url/i, weight: 4 }],
    section: /\bmap\b|location/i,
    tags: ["iframe", "div", "section"],
    maxAnchors: 1,
    window: 15,
    live: /google\.com\/maps|maps\.google/i,
    recommended: false,
  },
  {
    key: "call_button",
    title: "Call button",
    description: "Click-to-call phone links.",
    area: "Contact",
    color: "#30A46C",
    patterns: [{ re: /["'`{]\s*["'`]?tel:/i, weight: 4 }],
    fileHint: /float|header|contact/i,
    tags: ["a"],
    maxAnchors: 1,
    window: 6,
    live: /href="tel:/i,
    recommended: false,
  },
  {
    key: "social_links",
    title: "Social media links",
    description: "Links to your Facebook, Instagram, YouTube and other social pages.",
    area: "Contact",
    color: "#30A46C",
    patterns: [{ re: /facebook\.com|instagram\.com|twitter\.com|linkedin\.com|youtube\.com/i, weight: 3 }],
    section: /social|follow/i,
    tags: ["div", "ul", "nav"],
    maxAnchors: 1,
    window: 30,
    live: /facebook\.com|instagram\.com|youtube\.com/i,
    recommended: false,
  },
  {
    key: "hero_video",
    title: "Background video",
    description: "The video playing in the page header.",
    area: "Look & feel",
    color: "#F76B15",
    patterns: [{ re: /<video\b/i, weight: 4 }],
    section: /video/i,
    tags: ["video"],
    maxAnchors: 1,
    window: 4,
    live: /<video/i,
    recommended: false,
  },
  {
    key: "announcement_banner",
    title: "Announcement banner",
    description: "A promotion or announcement banner.",
    area: "Marketing",
    color: "#F76B15",
    patterns: [
      { re: /announcement|promo banner|top banner/i, weight: 3 },
      { re: /% off|limited (time )?offer/i, weight: 2 },
    ],
    section: /announcement|promo|banner|offer/i,
    tags: ["div", "section", "aside"],
    maxAnchors: 1,
    window: 20,
    recommended: false,
  },
  {
    key: "cookie_banner",
    title: "Cookie banner",
    description: "The cookie consent notice.",
    area: "Legal",
    color: "#6F6E77",
    patterns: [{ re: /cookie(s)? (consent|banner|notice|policy)|accept (all )?cookies/i, weight: 4 }],
    section: /cookie/i,
    tags: ["div", "section", "aside"],
    maxAnchors: 1,
    window: 20,
    live: /cookie/i,
    recommended: true,
  },
  {
    key: "search_box",
    title: "Search box",
    description: "The search box visitors use to find listings or products.",
    area: "Listings",
    color: "#E5484D",
    patterns: [
      { re: /type=["']search["']/i, weight: 4 },
      { re: /placeholder=["'][^"']*search/i, weight: 3 },
    ],
    tags: ["form", "div", "input"],
    maxAnchors: 1,
    window: 6,
    recommended: false,
  },
  {
    key: "wishlist",
    title: "Wishlist / Save",
    description: "The Save / wishlist buttons on listings.",
    area: "Listings",
    color: "#E5484D",
    patterns: [{ re: /wishlist|favou?rites?\b/i, weight: 2 }],
    fileHint: /card/i,
    tags: ["button", "a"],
    maxAnchors: 1,
    window: 8,
    recommended: false,
  },
];
