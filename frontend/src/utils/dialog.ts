import { Alert as NativeAlert, Platform } from 'react-native';

// React Native Web's Alert.alert is a no-op. Keep action callbacks on web.
export const Alert: Pick<typeof NativeAlert, 'alert'> = Platform.OS !== 'web' ? NativeAlert : {
  alert(title, message, buttons = []) {
    const text = [title, message].filter(Boolean).join('\n\n');
    if (buttons.length <= 1) {
      window.alert(text);
      buttons[0]?.onPress?.();
      return;
    }
    const cancel = buttons.find(b => b.style === 'cancel' || b.text === 'Cancel');
    const action = buttons.find(b => b !== cancel);
    const accepted = window.confirm([text, action?.text].filter(Boolean).join('\n\n'));
    (accepted ? action : cancel)?.onPress?.();
  },
};
