import {
  createStudioTemplateDraft,
  listStudioTemplates,
} from "../../../lib/domain/studio-templates/index.js";
import "./templates.css";

const areas = [
  { audience: "creator", label: "Creators", description: "Develop an idea, a series or a teaching partnership into a brief for discussion." },
  { audience: "brand", label: "Brands", description: "Describe a sponsorship, campaign or resource offer and the decisions it needs." },
  { audience: "academy", label: "Academy", description: "Build a learning outline in Course Studio, then add your own course details and lessons." },
] as const;

const odooTemplateActions: Record<string, number> = {
  "creator-pitch": 1044,
  "creator-series": 1045,
  "creator-teaching": 1046,
  "brand-sponsorship": 1047,
  "brand-campaign": 1048,
  "brand-resource": 1049,
  "academy-programme": 1050,
  "academy-workshop": 1051,
  "academy-resource": 1052,
};

const fieldLabels: Record<string, string> = {
  title: "Working title",
  synopsis: "Brief",
  shortDescription: "Short description",
  description: "Description",
  outcomes: "Learning outcomes",
  audience: "Who it is for",
  prerequisites: "Before starting",
  essentials: "Essential materials",
  recommendedTools: "Optional resources",
};

const workboards = [
  { label: "Creator workboard", action: 1054, description: "Creator ideas and series proposals" },
  { label: "Teaching partnerships", action: 1055, description: "Teaching proposals and production briefs" },
  { label: "Brand workboard", action: 1056, description: "Sponsorships, campaigns and resource offers" },
  { label: "Learning workboard", action: 1057, description: "Learning work in Odoo" },
  { label: "Learning review queue", action: 1058, description: "Learning work awaiting review" },
  { label: "Learning changes needed", action: 1059, description: "Learning work returned for changes" },
];

function OdooLink({ action, children, className }: {
  action: number;
  children: React.ReactNode;
  className?: string;
}) {
  return <a className={className} href={`https://tngo-tv.odoo.com/odoo/action-${action}`} target="_blank" rel="noopener noreferrer">
    {children}<span aria-hidden="true"> ↗</span><span className="templateVisuallyHidden"> (opens in a new tab)</span>
  </a>;
}

export default function StudioTemplatesPage() {
  return <main className="operationsWorkspace templateWorkspace">
    <header className="templateHeading">
      <p className="templateEyebrow">TNGo Operations</p>
      <h1>Templates</h1>
      <p>Choose a starting point for a creator proposal, brand brief or learning experience. Preview the guidance, then open the workspace where you want to work.</p>
    </header>

    <nav className="templateJumpLinks" aria-label="Template categories">
      {areas.map(area => <a href={`#${area.audience}-templates`} key={area.audience}>{area.label}</a>)}
      <a href="#workboards">Existing work</a>
    </nav>

    {areas.map(area => <section className="templateArea" id={`${area.audience}-templates`} aria-labelledby={`${area.audience}-heading`} key={area.audience}>
      <div className="templateAreaHeading">
        <h2 id={`${area.audience}-heading`}>{area.label}</h2>
        <p>{area.description}</p>
      </div>
      <div className="templateCardGrid">
        {listStudioTemplates({ audience: area.audience }).map(template => {
          const draft = createStudioTemplateDraft(template.id);
          return <article className="templateCard" key={template.id} aria-labelledby={`${template.id}-title`}>
            <h3 id={`${template.id}-title`}>{template.label}</h3>
            <p className="templateSummary">{template.summary}</p>
            <details className="templatePreview">
              <summary>Preview <span className="templateVisuallyHidden">{template.label} </span>guidance</summary>
              <div className="templatePreviewBody">
                <p>{draft.guidancePrompt}</p>
                {draft.sections.length > 0 && <>
                  <h4>Starting sections</h4>
                  <ol>{draft.sections.map(section => <li key={section.title}>{section.title}</li>)}</ol>
                  <p className="templatePreviewNote">The sections start empty. Add your own lessons and resources.</p>
                </>}
                <h4>Writing prompts</h4>
                <dl>{Object.entries(draft.fieldPrompts).map(([field, prompt]) => <div key={field}>
                  <dt>{fieldLabels[field] ?? "Details"}</dt><dd>{prompt}</dd>
                </div>)}</dl>
              </div>
            </details>
            <div className="templateActions">
              {area.audience === "academy" ? <>
                <a className="templatePrimaryAction" href={`/course-studio?template=${encodeURIComponent(template.id)}`}>Start in Course Studio<span className="templateVisuallyHidden">: {template.label}</span></a>
                <OdooLink action={odooTemplateActions[template.id]} className="templateSecondaryAction">Open Odoo learning draft<span className="templateVisuallyHidden">: {template.label}</span></OdooLink>
              </> : <OdooLink action={odooTemplateActions[template.id]} className="templatePrimaryAction">Open Odoo brief<span className="templateVisuallyHidden">: {template.label}</span></OdooLink>}
            </div>
          </article>;
        })}
      </div>
    </section>)}

    <aside className="templateWorkspaceNote" aria-label="Working with templates">
      <p><strong>Make the starting point your own.</strong> Replace prompts with confirmed details and review your work before saving or submitting it. Course publication follows the existing review process.</p>
      <p>Odoo opens in a new tab and may ask you to sign in. Work created there stays in Odoo; use Course Studio to create a TNGo Academy course.</p>
    </aside>

    <section className="templateBoards" id="workboards" aria-labelledby="workboards-heading">
      <div className="templateAreaHeading">
        <h2 id="workboards-heading">Continue existing work</h2>
        <p>Open the relevant Odoo workboard to find briefs, review requests and next steps.</p>
      </div>
      <ul>{workboards.map(board => <li key={board.action}>
        <OdooLink action={board.action}><strong>{board.label}</strong><span className="templateBoardDescription">{board.description}</span></OdooLink>
      </li>)}</ul>
    </section>
  </main>;
}
