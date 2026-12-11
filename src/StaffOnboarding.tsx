import { Button } from 'panelui-native/components/button';
import { Card } from 'panelui-native/components/card';
import { Input } from 'panelui-native/components/input';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Keyboard, Text, View } from 'react-native';
import type { Staff } from './identity';
import { validateDetails, type StaffDetails } from './staff-details';

const fields = [
  { key: 'firstName', label: 'First name', keyboardType: 'default', maxLength: 100 },
  { key: 'lastName', label: 'Last name', keyboardType: 'default', maxLength: 100 },
  { key: 'phone', label: 'Phone number', keyboardType: 'phone-pad', maxLength: 40 },
  { key: 'dob', label: 'Date of birth', keyboardType: 'number-pad', maxLength: 10 },
] as const;

const emptyDetails: StaffDetails = { firstName: '', lastName: '', phone: '', dob: '' };

function formatBirthday(text: string) {
  const digits = text.replace(/[^0-9]/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

type SignupProps = {
  onComplete: (details: StaffDetails) => void;
  onSignOut: () => void;
  saving: boolean;
  error?: string;
};

export function SignupScreen({ onComplete, onSignOut, saving, error }: SignupProps) {
  const [draft, setDraft] = useState(emptyDetails);
  const [submitted, setSubmitted] = useState(false);
  const inputs = useRef<Partial<Record<keyof StaffDetails, ComponentRef<typeof Input> | null>>>({});
  const { details, errors } = validateDetails(draft);

  function submit() {
    if (saving) return;
    setSubmitted(true);
    const invalid = fields.find(field => errors[field.key]);
    if (invalid) {
      inputs.current[invalid.key]?.focus();
      AccessibilityInfo.announceForAccessibility(`${invalid.label}. ${errors[invalid.key]}`);
      return;
    }
    Keyboard.dismiss();
    onComplete(details);
  }

  return <>
    <Text accessibilityRole="header" className="text-4xl font-semibold tracking-tight text-foreground">Set up your profile</Text>
    <Text className="mb-2 text-base text-muted-foreground">These details stay on this device for your current staff session.</Text>
    {fields.map(({ key, label, keyboardType, maxLength }, index) => {
      const next = fields[index + 1];
      const message = submitted ? errors[key] : undefined;
      return <Input
        key={key}
        ref={input => { inputs.current[key] = input; }}
        testID={`signup-${key}`}
        label={label}
        isRequired
        accessibilityLabel={label}
        accessibilityHint={message || (key === 'dob' ? 'Enter day, month and four-digit year.' : undefined)}
        errorMessage={message}
        placeholder={key === 'dob' ? 'DD/MM/YYYY' : undefined}
        keyboardType={keyboardType}
        maxLength={maxLength}
        autoCapitalize={keyboardType === 'default' ? 'words' : 'none'}
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        importantForAutofill="no"
        disabled={saving}
        returnKeyType={next ? 'next' : 'done'}
        submitBehavior={next ? 'submit' : 'blurAndSubmit'}
        onSubmitEditing={() => next ? inputs.current[next.key]?.focus() : submit()}
        value={draft[key]}
        onChangeText={value => setDraft(previous => ({
          ...previous, [key]: key === 'dob' ? formatBirthday(value) : value,
        }))}
      />;
    })}
    {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-sm text-destructive">{error}</Text> : null}
    <Button testID="signup-submit" fullWidth size="lg" loading={saving} disabled={saving} onPress={submit}>Complete signup</Button>
    <Button variant="ghost" fullWidth size="lg" disabled={saving} onPress={onSignOut}>Sign out</Button>
  </>;
}

type HomeProps = {
  profile: StaffDetails;
  staff: Staff;
  onSignOut: () => void;
};

export function HomeScreen({ profile, staff, onSignOut }: HomeProps) {
  return <>
    <Text testID="staff-home" accessibilityRole="header" className="text-4xl font-semibold tracking-tight text-foreground">Home</Text>
    <View className="mb-3 rounded-2xl bg-primary p-6">
      <Text className="text-3xl font-semibold tracking-tight text-primary-foreground">Welcome, {profile.firstName}.</Text>
    </View>
    <Card>
      <Card.Header><Card.Title>Your assignment</Card.Title></Card.Header>
      <Card.Content className="gap-4">
        <View className="gap-1">
          <Text className="text-sm text-muted-foreground">Staff role</Text>
          <Text className="text-xl font-semibold text-foreground">Role {staff.roleId}</Text>
        </View>
        <View className="h-px bg-border" />
        <View className="gap-1">
          <Text className="text-sm text-muted-foreground">Assigned location</Text>
          <Text className="text-xl font-semibold text-foreground">Location {staff.locationId}</Text>
        </View>
      </Card.Content>
    </Card>
    <Button testID="home-signout" variant="outline" fullWidth size="lg" onPress={onSignOut}>Sign out</Button>
  </>;
}
