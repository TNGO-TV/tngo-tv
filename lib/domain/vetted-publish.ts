/** A vetted business may put its own films and Stories live. Academy courses stay on TNGO review. */
export function isVettedBusiness(channel: { channelType?: string | null; verificationStatus?: string | null; publishingStatus?: string | null }) {
  return (channel.channelType === "manufacturer" || channel.channelType === "business")
    && channel.verificationStatus === "verified"
    && channel.publishingStatus === "active";
}
