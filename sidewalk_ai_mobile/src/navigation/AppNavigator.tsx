import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAppSettings } from '../context/SettingsContext';
import { AccessibilityMapScreen } from '../screens/AccessibilityMapScreen';
import { DetectionResultScreen } from '../screens/DetectionResultScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LiveCameraScreen } from '../screens/LiveCameraScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { VoiceAssistantScreen } from '../screens/VoiceAssistantScreen';
import { Colors } from '../theme/theme';
import { RootStackParamList } from './types';
import { voiceNavigationRef } from './voiceNavigation';
import { VoiceHeaderButton } from '../components/VoiceHeaderButton';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const AppNavigator: React.FC = () => {
  const { settings } = useAppSettings();

  return (
    <NavigationContainer ref={voiceNavigationRef}>
      <Stack.Navigator
        initialRouteName="Home"
        screenOptions={{
          headerStyle: { backgroundColor: Colors.backgroundSecondary },
          headerTintColor: Colors.textPrimary,
          headerTitleStyle: { fontWeight: '800', fontSize: 19 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: Colors.background },
          animation: settings.reducedMotion ? 'none' : 'fade',
          headerRight: () => <VoiceHeaderButton />,
        }}
      >
        <Stack.Screen
          name="Home"
          component={HomeScreen}
          options={{ title: 'BlindWalk AI' }}
        />
        <Stack.Screen
          name="LiveCamera"
          component={LiveCameraScreen}
          options={{ title: 'AI Object Detection' }}
        />
        <Stack.Screen
          name="VoiceAssistant"
          component={VoiceAssistantScreen}
          options={{ title: 'Voice Assistant' }}
        />
        <Stack.Screen
          name="DetectionResult"
          component={DetectionResultScreen}
          options={{ title: 'Detection Result' }}
        />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: 'Profile & Settings' }}
        />
        <Stack.Screen
          name="History"
          component={HistoryScreen}
          options={{ title: 'Detection History' }}
        />
        <Stack.Screen
          name="AccessibilityMap"
          component={AccessibilityMapScreen}
          options={{ title: 'Smart Map' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
