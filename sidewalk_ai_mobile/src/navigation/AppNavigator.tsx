import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AccessibilityMapScreen } from '../screens/AccessibilityMapScreen';
import { DetectionResultScreen } from '../screens/DetectionResultScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LiveCameraScreen } from '../screens/LiveCameraScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { Colors } from '../theme/theme';
import { RootStackParamList } from './types';
import { voiceNavigationRef } from './voiceNavigation';
import { VoiceHeaderButton } from '../components/VoiceHeaderButton';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const AppNavigator: React.FC = () => {
  return (
    <NavigationContainer ref={voiceNavigationRef}>
      <Stack.Navigator
        initialRouteName="Home"
        screenOptions={{
          headerStyle: { backgroundColor: Colors.surface },
          headerTintColor: Colors.textPrimary,
          headerTitleStyle: { fontWeight: '800', fontSize: 19 },
          contentStyle: { backgroundColor: Colors.background },
          animation: 'none',
          headerRight: () => <VoiceHeaderButton />,
        }}
      >
        <Stack.Screen
          name="Home"
          component={HomeScreen}
          options={{ title: 'Sidewalk AI' }}
        />
        <Stack.Screen
          name="LiveCamera"
          component={LiveCameraScreen}
          options={{ title: 'Live Obstacle Detection' }}
        />
        <Stack.Screen
          name="DetectionResult"
          component={DetectionResultScreen}
          options={{ title: 'Detection Result' }}
        />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: 'Settings' }}
        />
        <Stack.Screen
          name="History"
          component={HistoryScreen}
          options={{ title: 'Detection History' }}
        />
        <Stack.Screen
          name="AccessibilityMap"
          component={AccessibilityMapScreen}
          options={{ title: 'Accessibility Map' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};

