/** Internal SQL aliases only. Never pass request input to this builder. */
export function shortFormEligibleSql(assetAlias: string) {
  if (!/^[a-z_]+$/.test(assetAlias)) throw new Error("Invalid internal asset alias");
  return `EXISTS (SELECT 1 FROM verified_studio_video_slots slot WHERE slot.asset_id=${assetAlias}.id AND slot.slot='story')`;
}
