import {env} from 'cloudflare:workers';
import {SiteHeader} from '../site-header';
import {InvitationShell} from '../invite/invite-shell';
import {AccountFrame} from './account-frame';
import {InvitationSignUp} from './invitation-sign-up';
import {AccountPanel} from './account-panel';
import {clerkConfiguration,type ClerkEnvironment} from '../../lib/server/clerk-configuration';
import {safeAccountReturnTo} from '../../lib/auth/customer';
import '../invite/invite.css';
import './account.css';
type Props={mode:'sign-in'|'sign-up'|'account';returnTo?:unknown};
export function AccountScreen({mode,returnTo}:Props){
 const config=clerkConfiguration(env as ClerkEnvironment),destination=safeAccountReturnTo(returnTo);
 const unavailable=<p role="status">Account access is unavailable.</p>;
 if(mode==='sign-up')return <InvitationShell><main className="invitationPage"><h1>Sign up</h1>{config.enabled?<InvitationSignUp returnTo={destination}/>:unavailable}</main></InvitationShell>;
 if(mode==='account')return <AccountFrame enabled={config.enabled}/>;
 return <><SiteHeader/><main className="accountPage"><div className="accountMain"><section className="accountIntro"><p className="accountEyebrow">Watch · Learn · Connect</p><h1>Welcome back.</h1><p>One account for your films, learning and community.</p><a href="/academy">Explore the Academy <span aria-hidden="true">→</span></a></section><section className="accountCard" aria-label="Account access">{config.enabled?<AccountPanel mode={mode} returnTo={destination}/>:unavailable}</section></div></main></>;
}
