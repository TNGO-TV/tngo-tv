import { defaultHomepage } from '../lib/domain/homepage';
import { publicHomepage } from '../lib/server/homepage';
import { HomepageView } from './homepage-view';

export const dynamic = 'force-dynamic';

export default async function Home() {
  let content = defaultHomepage;
  try {
    content = await publicHomepage();
  } catch {
    // Keep the explicitly selected public edition available during a database outage.
  }
  return <HomepageView content={content} />;
}
