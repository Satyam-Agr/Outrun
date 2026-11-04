/**
 * Mobile Haptics Service
 * Provides tactile feedback for mobile browsers via Vibration API,
 * architected for drop-in replacement with `@capacitor/haptics` on native iOS & Android.
 */
class HapticsService {
  private isSupported: boolean;

  constructor() {
    this.isSupported = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  }

  /**
   * Quick tactile tap (button clicks, mode changes)
   */
  lightTap(): void {
    if (this.isSupported) {
      navigator.vibrate(15);
    }
  }

  /**
   * Radar sweep blip
   */
  radarPulse(): void {
    if (this.isSupported) {
      navigator.vibrate([20, 60, 20]);
    }
  }

  /**
   * Hunter proximity warning (rapid stutter)
   */
  dangerWarning(): void {
    if (this.isSupported) {
      navigator.vibrate([100, 50, 100, 50, 150]);
    }
  }

  /**
   * Successful tag confirmation
   */
  tagSuccess(): void {
    if (this.isSupported) {
      navigator.vibrate([200, 100, 200]);
    }
  }
}

export const haptics = new HapticsService();
