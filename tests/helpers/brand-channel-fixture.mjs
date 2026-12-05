export function brandChannelFixture(slug) {
  return {
    id: "fixture-" + slug,
    slug,
    name: "Fixture " + slug,
    description: "Fixture description",
    channelPath: "/brands/" + slug,
    officialChannelDisclosure: "Official fixture channel for " + slug,
    contact: {
      officialUrl: "https://fixture.test/contact",
      recipients: [{ id: "sales", label: "Sales", email: "sales@fixture.test" }],
    },
    logo: { hero: "", card: "", compact: "" },
    hero: { image: "" },
    featuredVideoIds: [],
    socialLinks: [],
  };
}
