import {SiteHeader} from '../site-header';
import {AgeGateBoundary} from '../age-gate';
import {TvFocus} from '../watch/tv-focus';
import {SearchApp} from './search-app';
import './search.css';
export const metadata={title:'Search | TNGO TV',robots:{index:false,follow:false}};
export default function SearchPage(){return <div id="search-root"><SiteHeader foundations/><AgeGateBoundary/><SearchApp/><TvFocus rootId="search-root"/></div>;}
