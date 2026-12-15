import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsProvider } from './src/context/SettingsContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { VoiceAssistantProvider } from './src/voice/VoiceAssistantProvider';

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <VoiceAssistantProvider>
          <StatusBar style="light" />
          <AppNavigator />
        </VoiceAssistantProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
