import { fetch as nativeFetch } from 'expo/fetch';
import * as Network from 'expo-network';
import * as ScreenCapture from 'expo-screen-capture';
import { StatusBar } from 'expo-status-bar';
import { Button } from 'panelui-native/components/button';
import { Field } from 'panelui-native/components/field';
import { Input } from 'panelui-native/components/input';
import { PanelUIProvider } from 'panelui-native/provider';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { identityClient, identityOrigin } from './identity';
import { sessionController } from './session';
import { credentials } from './storage';

const api = identityClient(() => identityOrigin(process.env.EXPO_PUBLIC_IDENTITY_URL, __DEV__), nativeFetch);
const session = sessionController(api, credentials);

function AccessForm({ message }: { message?: string }) {
  const [code, setCode] = useState('');
  function submit() {
    void session.signIn(code);
  }
  return <>
    <Text accessibilityRole="header" className="text-4xl font-semibold tracking-tight text-foreground">Staff sign-in</Text>
    <Text className="mb-4 text-base text-muted-foreground">Enter the one-time code from your administrator.</Text>
    <Field invalid={Boolean(message)}>
      <Field.Label>Access code</Field.Label>
      <Input
        accessibilityLabel="Access code" placeholder="Enter or paste your code"
        value={code} onChangeText={setCode} secureTextEntry autoCapitalize="none"
        autoCorrect={false} spellCheck={false} autoComplete="off" importantForAutofill="no"
        textContentType="none" maxLength={256} returnKeyType="go" onSubmitEditing={submit}
      />
      {message ? <Field.Error>{message}</Field.Error> : null}
    </Field>
    <Button fullWidth size="lg" disabled={!code.trim()} onPress={submit}>Sign in</Button>
  </>;
}

function StaffScreen() {
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  useEffect(() => {
    let foreground = AppState.currentState === 'active';
    let offline = false;
    const onChange = AppState.addEventListener('change', next => {
      foreground = next === 'active';
      if (!foreground) session.lock();
      else void session.activate();
    });
    const network = Network.addNetworkStateListener(value => {
      const wasOffline = offline;
      offline = value.isConnected === false || value.isInternetReachable === false;
      if (foreground && offline) session.disconnected();
      else if (foreground && wasOffline) void session.activate();
    });
    if (foreground) void session.activate();
    const timer = setInterval(() => { if (foreground && !offline) void session.refresh(); }, 30000);
    return () => { session.lock(); onChange.remove(); network.remove(); clearInterval(timer); };
  }, []);

  let body;
  switch (state.kind) {
    case 'signIn':
      body = <AccessForm message={state.message} />;
      break;
    case 'profile':
      body = <>
        <Text accessibilityRole="header" className="text-4xl font-semibold tracking-tight text-foreground">Your assignment</Text>
        <View className="my-3 gap-4 rounded-2xl border border-border bg-card px-5 py-5">
          <View className="gap-1">
            <Text className="text-sm text-muted-foreground">Staff role</Text>
            <Text className="text-xl font-semibold text-foreground">Role {state.staff.roleId}</Text>
          </View>
          <View className="h-px bg-border" />
          <View className="gap-1">
            <Text className="text-sm text-muted-foreground">Assigned location</Text>
            <Text className="text-xl font-semibold text-foreground">Location {state.staff.locationId}</Text>
          </View>
        </View>
        <Button variant="outline" size="lg" fullWidth onPress={() => void session.signOut()}>Sign out</Button>
      </>;
      break;
    case 'unavailable':
      body = <>
        <Text accessibilityRole="header" className="text-3xl font-semibold text-foreground">Connection required</Text>
        <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">{state.message}</Text>
        <Button size="lg" fullWidth onPress={() => void session.activate()}>Try again</Button>
        <Button size="lg" variant="ghost" onPress={() => void session.signOut()}>Sign out</Button>
      </>;
      break;
    default:
      body = <View accessibilityLiveRegion="polite" className="items-center gap-3 py-8">
        <ActivityIndicator accessibilityElementsHidden />
        <Text className="text-base text-foreground">
          {state.kind === 'exchanging' ? 'Signing in…' : state.kind === 'signingOut' ? 'Signing out…' : 'Checking access…'}
        </Text>
      </View>;
  }
  return <SafeAreaView style={{ flex: 1 }}>
    <StatusBar style="auto" />
    <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow: 1}} className="bg-background">
        <View className="mx-auto w-full max-w-lg flex-1 px-7 pb-8 pt-7">
          <View className="flex-row items-center gap-3 border-b border-border pb-5">
            <View accessible={false} importantForAccessibility="no-hide-descendants" className="flex-row items-center gap-0.5">
              <View className="h-3 w-1.5 rounded-full bg-primary" />
              <View className="h-6 w-1.5 rounded-full bg-primary" />
              <View className="h-4 w-1.5 rounded-full bg-primary" />
            </View>
            <Text className="text-lg font-bold tracking-tight text-foreground">SankirtanX</Text>
          </View>
          <View className="flex-1 justify-center gap-4 py-10">{body}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export default function App() {
  ScreenCapture.usePreventScreenCapture();
  useEffect(() => {
    if (Platform.OS === 'ios') void ScreenCapture.enableAppSwitcherProtectionAsync();
  }, []);
  return <SafeAreaProvider><PanelUIProvider><StaffScreen /></PanelUIProvider></SafeAreaProvider>;
}
