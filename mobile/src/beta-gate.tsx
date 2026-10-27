import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Modal, View } from 'react-native';
import { Action, Copy, Mark } from './foundations.tsx';
import { colors } from './theme.ts';
import { createTransport } from './transport.ts';
import { usePublicResource } from './public-resource.ts';
import { parseBetaAccess, invitationWebURL } from './beta.ts';
import { TEST_SITE } from './runtime.ts';

export function BetaGate({ api, signedIn, signIn, children, authScreen = false }: {
  api: ReturnType<typeof createTransport>; signedIn: boolean; signIn: () => void; children: React.ReactNode; authScreen?: boolean;
}) {
  const resource = usePublicResource(useCallback((signal) => api.request('/api/beta/access', parseBetaAccess, { signal, auth: 'optional' }), [api]));
  if (authScreen) return <>{children}</>;
  if (resource.data && (!resource.data.gate || resource.data.accepted)) return <>{children}</>;
  return <View testID="beta-access-screen" style={{ padding: 20, gap: 20, alignItems: 'center' }}>
    <Mark />
    <Action label="Request access" onPress={() => void Linking.openURL(`${TEST_SITE}/request-access`)} />
    {!signedIn && <Action label="Sign in" secondary onPress={signIn} />}
    {signedIn && <Action label="Check access" secondary onPress={resource.retry} />}
  </View>;
}

export function InviteLinks({ children }: { children: React.ReactNode }) {
  const [invitation, setInvitation] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const receive = (url: string | null) => { if (alive && url) setInvitation(invitationWebURL(url)); };
    void Linking.getInitialURL().then(receive).catch(() => {});
    const link = Linking.addEventListener('url', ({ url }) => receive(url));
    const state = AppState.addEventListener('change', value => { if (value !== 'active') setInvitation(null); });
    return () => { alive = false; link.remove(); state.remove(); };
  }, []);
  return <>{children}<Modal visible={!!invitation} transparent onRequestClose={() => setInvitation(null)}>
    <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: colors.deep }} testID="beta-invitation-screen">
      <View style={{ gap: 20, alignItems: 'center' }}><Mark /><Copy kind="h2">Join TNGO</Copy>
        <Action label="Continue on web" onPress={() => {
          const url = invitation; setInvitation(null);
          if (url) void Linking.openURL(url).catch(() => {});
        }} />
        <Action label="Close" secondary onPress={() => setInvitation(null)} />
      </View>
    </View>
  </Modal></>;
}
