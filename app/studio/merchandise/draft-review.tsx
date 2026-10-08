import { money, type Snapshot } from "./review-contract";
const reference = (id: number | null) => id === null ? "None" : String(id);
const references = (ids: number[]) => ids.length ? ids.join(", ") : "None";
export function DraftReview({snapshot: s, hash}: {snapshot: Snapshot; hash: string}) {
 const headings = ["Credit note reference","Company reference","Customer reference","Currency","Document type","Original invoice reference","Journal reference","Accounting date","Credit note date","Accounting reference","Untaxed amount","Tax","Total"];
 const values = [s[0],s[1],s[2],s[3],"Customer credit note",s[5],s[6],s[7],s[8],s[9],money(s[10]),money(s[11]),money(s[12])];
 return <section aria-labelledby="merch-draft-heading"><h3 id="merch-draft-heading">Exact draft accounting snapshot</h3><p>Review every credit line and balanced journal entry before approving this draft. References below are read-only.</p>
  <dl className="merchFacts">{headings.map((label,i)=><div key={label}><dt>{label}</dt><dd>{values[i]}</dd></div>)}</dl>
  <h4>Credit lines</h4>{s[13].map(r=><article className="merchLine" key={r[0]}><h5>{r[3]}</h5><dl className="merchFacts">
   {[["Line reference",r[0]],["Product reference",reference(r[1])],["Account reference",r[2]],["Quantity",r[4]],["Unit price",money(r[5])],["Discount",r[6]+"%"],["Tax references",references(r[7])],["Sales line references",references(r[8])],["Subtotal",money(r[9])],["Tax amount",money(r[10]-r[9])],["Line total",money(r[10])]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl></article>)}
  <h4>Journal entries</h4>{s[14].map(r=><article className="merchLine" key={r[0]}><h5>{r[1] === "product" ? "Product entry" : r[1] === "payment_term" ? "Payment term entry" : r[1].replaceAll("_"," ")} · {r[0]}</h5><dl className="merchFacts">
   {[["Entry reference",r[0]],["Entry type",r[1]],["Account reference",reference(r[2])],["Customer reference",reference(r[3])],["Currency",r[4]],["Debit",money(Math.max(0,r[5]))],["Credit",money(Math.max(0,-r[5]))],["Signed balance",money(r[5])],["Amount in currency",money(r[6])],["Tax line reference",reference(r[7])],["Tax repartition reference",reference(r[8])]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl></article>)}
  <p>Journal balance: {money(s[14].reduce((sum,row)=>sum+row[5],0))}</p><p className="merchReference">Snapshot fingerprint: <code>{hash}</code></p>
 </section>;
}
