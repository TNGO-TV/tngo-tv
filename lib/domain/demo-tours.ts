/**
 * Interactive "see it before you join" demos for partners. Everything a visitor
 * types stays in their browser tab; nothing is uploaded, saved or published.
 * Copy here must only describe features TNGO actually offers.
 */
export type DemoAudience = "brand" | "creator" | "instructor" | "advertiser";

export type DemoField =
  | { key: string; kind: "text"; label: string; placeholder: string; max: number }
  | { key: string; kind: "textarea"; label: string; placeholder: string; max: number }
  | { key: string; kind: "image"; label: string; hint: string }
  | { key: string; kind: "colour"; label: string }
  | { key: string; kind: "list"; label: string; placeholder: string; count: number; max: number }
  | { key: string; kind: "choice"; label: string; options: readonly string[] };

export type DemoStep = {
  id: string;
  /** The part of the preview this step points at. */
  section: string;
  title: string;
  body: string;
  tip?: string;
  fields?: readonly DemoField[];
};

export type DemoTour = {
  audience: DemoAudience;
  path: string;
  label: string;
  headline: string;
  intro: string;
  defaults: Record<string, string | string[]>;
  steps: readonly DemoStep[];
  cta: { label: string; href: string; note: string };
};

const seoStep = (who: string): DemoStep => ({
  id: "seo", section: "seo", title: "Found on search, as standard",
  body: `Every ${who} page is built for search engines from day one: a clear page title and description, a permanent web address, and an entry in TNGO's sitemap so Google and Bing can find it. You don't pay extra or set anything up.`,
  tip: "This is roughly how your page could appear in search results. What search engines actually show is up to them.",
});

const embedStep = (what: string): DemoStep => ({
  id: "embed", section: "embed", title: "Premium: put the player on your own website",
  body: `Premium partners can embed the TNGO player on their own website, so ${what} play on your site as well as on TNGO. You copy one short code snippet into your web page.`,
  tip: "The code shown is an illustration of what you'd paste. Embedding is part of Premium.",
});

export const DEMO_TOURS: Record<DemoAudience, DemoTour> = {
  brand: {
    audience: "brand", path: "/demo/brand", label: "Brands",
    headline: "Your brand channel, built in minutes",
    intro: "Follow the steps and watch your channel take shape. Type your details, add a logo and banner, and see exactly what viewers will see.",
    defaults: { name: "Your Brand", tagline: "Precision rifles, built to last.", accent: "#C5DA20", website: "www.yourbrand.com",
      films: ["Factory tour", "Product launch", "How it's made"], enquiries: ["Sales", "Dealer enquiries"] },
    steps: [
      { id: "welcome", section: "header", title: "This is your channel", body: "One official page for your brand on TNGO. It uses the same layout as every brand channel, so it always looks clean and professional, and your branding makes it yours.",
        fields: [{ key: "name", kind: "text", label: "Brand name", placeholder: "e.g. Hardy Rifles", max: 60 }] },
      { id: "identity", section: "identity", title: "Your logo and introduction", body: "Upload your logo and write a short introduction. A gold verification mark shows viewers this is your official channel.",
        tip: "Use a transparent logo. Keep the introduction factual, under 600 characters.",
        fields: [{ key: "logo", kind: "image", label: "Logo", hint: "PNG or SVG with a transparent background" }, { key: "tagline", kind: "textarea", label: "Introduction", placeholder: "What you make and what viewers can expect", max: 600 }] },
      { id: "banner", section: "banner", title: "Your banner and colour", body: "Your banner fills the top of the page. It is cropped neatly for desktop, tablet and phone, so keep the main subject near the middle.",
        fields: [{ key: "banner", kind: "image", label: "Banner photo", hint: "A wide photo without text works best" }, { key: "accent", kind: "colour", label: "Highlight colour" }] },
      { id: "website", section: "actions", title: "Website and Shop Now", body: "Your website appears beneath your name, and the Shop Now button sends viewers straight to your online store.",
        fields: [{ key: "website", kind: "text", label: "Website", placeholder: "www.yourbrand.com", max: 80 }] },
      { id: "films", section: "films", title: "Three featured films", body: "Pick your three best films for the top of your channel. Viewers can open your full film library from there, and you can change your picks at any time in Brand Studio.",
        tip: "Premium channels can feature up to twelve films and twelve products.",
        fields: [{ key: "films", kind: "list", label: "Film titles", placeholder: "Film title", count: 3, max: 60 }] },
      { id: "photos", section: "photos", title: "Photographs", body: "Add product and lifestyle photos. Viewers can open each one full size." },
      { id: "contact", section: "contact", title: "Enquiries go to the right people", body: "Set up enquiry types such as Sales or Dealers. Viewers see only the labels. Messages reach your team without your email addresses ever being shown.",
        fields: [{ key: "enquiries", kind: "list", label: "Enquiry types", placeholder: "e.g. Sales", count: 2, max: 30 }] },
      seoStep("channel"),
      embedStep("your films"),
      { id: "publish", section: "header", title: "Review, then publish", body: "When you're ready, TNGO checks your channel and films before anything goes public. Nothing is published automatically.", tip: "That's the tour. Keep changing things in the preview, or get started for real." },
    ],
    cta: { label: "Read the brand setup guide", href: "/brand-channel-guide", note: "Invited brands sign in to Brand Studio with the email on their invitation." },
  },
  creator: {
    audience: "creator", path: "/demo/creator", label: "Creators",
    headline: "Your creator channel, your way",
    intro: "See how your films, profile and brand work come together on TNGO. Fill in each step and watch your channel update.",
    defaults: { name: "Your Name", handle: "@yourchannel", bio: "Long-range shooting, gear reviews and field trips.", accent: "#C5DA20",
      films: ["1,000 yards in the wind", "Budget scope test", "Hunting season prep"], brand: "A partner brand" },
    steps: [
      { id: "welcome", section: "header", title: "Welcome to your channel", body: "Your own page on TNGO, where viewers find all your films in one place.",
        fields: [{ key: "name", kind: "text", label: "Channel name", placeholder: "Your name or channel name", max: 50 }, { key: "handle", kind: "text", label: "Handle", placeholder: "@yourchannel", max: 30 }] },
      { id: "profile", section: "identity", title: "Profile photo and bio", body: "Add a photo and a short bio so viewers know who you are and what you film.",
        fields: [{ key: "avatar", kind: "image", label: "Profile photo", hint: "A clear, square photo" }, { key: "bio", kind: "textarea", label: "Bio", placeholder: "What your channel is about", max: 300 }] },
      { id: "banner", section: "banner", title: "Banner and colour", body: "A banner photo and highlight colour give your channel its look.",
        fields: [{ key: "banner", kind: "image", label: "Banner photo", hint: "A wide photo works best" }, { key: "accent", kind: "colour", label: "Highlight colour" }] },
      { id: "films", section: "films", title: "Upload your films", body: "Upload a film, confirm you own the rights (including any music), and send it for review. TNGO checks it before it goes live; nothing is published without your say-so.",
        fields: [{ key: "films", kind: "list", label: "Film titles", placeholder: "Film title", count: 3, max: 60 }] },
      { id: "brands", section: "collab", title: "Work with brands", body: "Submit films to brands on TNGO. When a brand approves, your film can appear on their official channel, credited to you. Sponsored work is always clearly labelled.",
        fields: [{ key: "brand", kind: "text", label: "Brand you'd like to work with", placeholder: "Brand name", max: 40 }] },
      seoStep("creator channel"),
      embedStep("your films"),
      { id: "publish", section: "header", title: "Join the Creator plan", body: "The Creator plan is a monthly subscription that you can cancel at any time. Your invoices are available in your account.", tip: "That's the tour. Keep experimenting, or get started for real." },
    ],
    cta: { label: "Join TNGO", href: "/sign-up", note: "Plan details are shown before you pay." },
  },
  instructor: {
    audience: "instructor", path: "/demo/instructor", label: "Instructors",
    headline: "Teach on TNGO Academy",
    intro: "See how your instructor profile, courses and bookings look to learners. Fill in each step and the preview updates as you go.",
    defaults: { name: "Your Name", headline: "Certified firearms instructor", accent: "#C5DA20", course: "Firearms safety fundamentals",
      lessons: ["Safe handling", "Range rules", "Cleaning and storage", "Live-fire basics"], price: "49", level: "Beginner" },
    steps: [
      { id: "welcome", section: "header", title: "Your instructor profile", body: "Learners find you through your Academy profile. TNGO verifies instructors before their profiles go live.",
        fields: [{ key: "name", kind: "text", label: "Your name", placeholder: "Full name", max: 50 }, { key: "headline", kind: "text", label: "Headline", placeholder: "e.g. Range safety officer", max: 70 }] },
      { id: "photo", section: "identity", title: "Photo and colour", body: "A friendly, professional photo helps learners trust you.",
        fields: [{ key: "avatar", kind: "image", label: "Profile photo", hint: "A clear head-and-shoulders photo" }, { key: "accent", kind: "colour", label: "Highlight colour" }] },
      { id: "course", section: "course", title: "Build a course", body: "Give your course a title and level, then add lessons. Each lesson can have its own video, and learners pick up where they left off.",
        fields: [{ key: "course", kind: "text", label: "Course title", placeholder: "Course title", max: 70 }, { key: "level", kind: "choice", label: "Level", options: ["Beginner", "Intermediate", "Advanced"] }, { key: "lessons", kind: "list", label: "Lessons", placeholder: "Lesson title", count: 4, max: 50 }] },
      { id: "price", section: "price", title: "Set your price", body: "Offer a course free or set a price. Learners pay securely by card, and receipts are handled for you.",
        fields: [{ key: "price", kind: "text", label: "Course price (USD)", placeholder: "49", max: 6 }] },
      { id: "bookings", section: "bookings", title: "One-to-one bookings", body: "Learners can book sessions with you in the free time slots you set. Bookings and cancellations go straight to your calendar." },
      seoStep("instructor and course"),
      embedStep("your course videos"),
      { id: "publish", section: "header", title: "Review, then publish", body: "TNGO checks each course before it opens to learners. Instructors pay no monthly fee.", tip: "That's the tour. Keep experimenting, or get in touch to start teaching." },
    ],
    cta: { label: "Talk to us about teaching", href: "/enquire", note: "We'll set up your instructor account with you." },
  },
  advertiser: {
    audience: "advertiser", path: "/demo/advertiser", label: "Advertisers",
    headline: "Reach shooters, hunters and outdoor fans",
    intro: "See how a sponsorship looks on TNGO and how simple it is to run. Add your details and watch the placement update.",
    defaults: { name: "Your Company", message: "Gear trusted in the field.", accent: "#C5DA20", placement: "Homepage partner", website: "www.yourcompany.com" },
    steps: [
      { id: "welcome", section: "header", title: "Sponsor TNGO", body: "Put your company in front of an audience that's into shooting sports, hunting and the outdoors, with placements that sit naturally alongside the content.",
        fields: [{ key: "name", kind: "text", label: "Company name", placeholder: "Company name", max: 50 }] },
      { id: "placement", section: "placement", title: "Choose a placement", body: "Pick where you appear: a homepage partner slot, or sponsorship of a channel or show.",
        fields: [{ key: "placement", kind: "choice", label: "Placement", options: ["Homepage partner", "Channel sponsor", "Show sponsor"] }] },
      { id: "creative", section: "creative", title: "Your creative", body: "Add your logo, a short message and a link. Everything is reviewed before it goes live.",
        fields: [{ key: "logo", kind: "image", label: "Logo", hint: "PNG or SVG" }, { key: "message", kind: "text", label: "Message", placeholder: "One short line", max: 70 }, { key: "website", kind: "text", label: "Link", placeholder: "www.yourcompany.com", max: 80 }, { key: "accent", kind: "colour", label: "Brand colour" }] },
      { id: "label", section: "creative", title: "Always clearly labelled", body: "Sponsored placements are always marked as sponsored. TNGO keeps paid placements separate from its editorial content, which is what makes viewers trust it." },
      { id: "billing", section: "billing", title: "Simple billing", body: "TNGO agrees the price with you. You pay online by card, and the invoice and receipt are in your account. Refunds are credited back properly." },
      { id: "publish", section: "header", title: "Go live", body: "Once your creative is approved and paid, your placement goes live on the dates agreed.", tip: "That's the tour. Keep experimenting, or talk to us about a campaign." },
    ],
    cta: { label: "Talk to us about sponsorship", href: "/advertise", note: "We'll put together a placement plan with you." },
  },
};

export const DEMO_AUDIENCES: readonly DemoAudience[] = ["brand", "creator", "instructor", "advertiser"];
export const isDemoAudience = (value: string): value is DemoAudience => (DEMO_AUDIENCES as readonly string[]).includes(value);
