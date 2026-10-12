import type { NewsBlock, NewsSpan } from "../../lib/domain/news";

function Spans({ spans }: { spans: NewsSpan[] }) {
  return <>{spans.map((span, index) => {
    let node: React.ReactNode = span.t;
    if (span.c) node = <code>{node}</code>;
    if (span.i) node = <em>{node}</em>;
    if (span.b) node = <strong>{node}</strong>;
    if (span.href) node = <a href={span.href} rel="noopener" target="_blank">{node}</a>;
    return <span key={index}>{node}</span>;
  })}</>;
}

const allItalic = (spans: NewsSpan[]) => spans.length > 0 && spans.every(span => span.i || !span.t.trim());

/** Renders a stored article. After a story heading, the first italic paragraph is the
 *  standfirst and the next is the dateline, as written in the Newsroom. */
export function ArticleBody({ blocks }: { blocks: NewsBlock[] }) {
  let afterHeading = -1;
  return <div className="newsBody">{blocks.map((block, index) => {
    if (block.type === "h2" || block.type === "h3" || block.type === "h4") {
      afterHeading = 0;
      const sources = /^sources$/i.test(block.spans.map(s => s.t).join("").trim());
      const Tag = block.type;
      return <Tag key={index} className={sources ? "newsSourcesHeading" : undefined}><Spans spans={block.spans} /></Tag>;
    }
    if (block.type === "p") {
      const italic = allItalic(block.spans);
      const role = italic && afterHeading === 0 ? "newsStandfirst" : italic && afterHeading === 1 ? "newsDateline" : undefined;
      afterHeading = italic && afterHeading >= 0 && afterHeading < 2 ? afterHeading + 1 : -1;
      return <p key={index} className={role}><Spans spans={block.spans} /></p>;
    }
    afterHeading = -1;
    if (block.type === "quote") return <blockquote key={index}><Spans spans={block.spans} /></blockquote>;
    if (block.type !== "ul" && block.type !== "ol") return <hr key={index} />;
    const List = block.type;
    return <List key={index}>{block.items.map((item, i) => <li key={i}><Spans spans={item} /></li>)}</List>;
  })}</div>;
}
