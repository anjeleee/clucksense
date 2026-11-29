/**
 * Static sample data for the public Landing ("/") and Login ("/login") interactive previews.
 * Strictly static demo data: NEVER fetched from any API or database, and always
 * labeled visibly as sample data. Zero invented performance metrics or diagnoses.
 */

export interface SampleChickenBox {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  outlier?: boolean;
  interactive?: boolean;
  label?: string;
  zone?: string;
  farmerSummary?: string;
  farmerAction?: string;
}

export interface SampleAlertItem {
  id: string;
  timeLabel: string;
  cameraName: string;
  locationLabel: string;
  behaviorType: 'isolation' | 'prolonged_inactivity' | 'erratic_movement';
  trackId: number;
  needsInspection?: boolean;
  whereToLook: string;
}

export interface StoryboardStep {
  id: string;
  number: string;
  shortTitle: string;
  tabLabel: string;
  stepLabel: string;
  heading: string;
  summary: string;
  sentences: [string, string];
  diagramType: 'watch' | 'flag' | 'alert' | 'check';
}

export interface BehaviorSpecCard {
  id: 'isolation' | 'prolonged_inactivity' | 'erratic_movement';
  indexLabel: string;
  monoLabel: string;
  title: string;
  description: string;
  whatCameraSees: string;
  whatToCheck: string;
}

export const PREVIEW_WINDOW_META = {
  title: 'Live Monitoring',
  addressLabel: 'clucksense.farm / live / camera-2',
  badge: 'Sample data',
  caption: 'Illustration with sample data, not real results.'
} as const;

export const HERO_STAT_TILES = [
  { value: '3', label: 'behaviors flagged' },
  { value: 'Live', label: 'count per camera view' },
  { value: 'View-only', label: 'access for staff' }
] as const;

/**
 * Calibrated bounding-box coordinates on the 1000x562 (16:9) sample overhead broiler pen camera frame
 * (`/brand/sample-pen-camera.jpg`). Normal flock birds sit near the drinker/feeder lines on the left;
 * Bird #14 sits isolated in the upper-right open litter zone.
 */
export const SAMPLE_LIVE_FRAME = {
  imageUrl: '/brand/sample-pen-camera.jpg',
  cameraCode: 'CAM-02',
  cameraName: 'Camera 2 · Grower House 1',
  chickensInView: 14,
  activeAlerts: 1,
  outlierLabel: 'Possible isolation',
  boxes: [
    { id: 1, x: 30, y: 318, w: 102, h: 82 },
    { id: 2, x: 136, y: 354, w: 104, h: 82 },
    { id: 3, x: 218, y: 422, w: 96, h: 98 },
    {
      id: 4,
      x: 362,
      y: 394,
      w: 94,
      h: 100,
      interactive: true,
      label: 'Normal flock activity',
      zone: 'Feeder line, lower center',
      farmerSummary: 'Moving and feeding alongside nearby broilers with normal group spacing.',
      farmerAction: 'No alert triggered. Routine visual check only.'
    },
    { id: 5, x: 106, y: 262, w: 78, h: 58 },
    { id: 6, x: 202, y: 270, w: 88, h: 78 },
    { id: 7, x: 262, y: 310, w: 96, h: 78 },
    { id: 8, x: 396, y: 320, w: 92, h: 76 },
    { id: 9, x: 224, y: 248, w: 80, h: 48 },
    { id: 10, x: 254, y: 204, w: 50, h: 48 },
    { id: 11, x: 318, y: 194, w: 70, h: 56 },
    { id: 12, x: 416, y: 238, w: 82, h: 70 },
    { id: 13, x: 432, y: 202, w: 70, h: 44 },
    {
      id: 14,
      x: 744,
      y: 174,
      w: 86,
      h: 64,
      outlier: true,
      interactive: true,
      label: 'Possible isolation',
      zone: 'South Bay, right open floor',
      farmerSummary: 'Separated away from the main flock near the drinker and feeder lines.',
      farmerAction: 'Warning indicator: visit Camera 2 South Bay to inspect this bird in person.'
    }
  ] as SampleChickenBox[]
};

export const SAMPLE_ALERTS: SampleAlertItem[] = [
  {
    id: 'sample-alert-1',
    timeLabel: '3:42 PM PHT',
    cameraName: 'Camera 2',
    locationLabel: 'Grower House 1, South Bay',
    behaviorType: 'isolation',
    trackId: 14,
    needsInspection: true,
    whereToLook: 'Check the open litter area on the right side of South Bay away from the feeder line.'
  },
  {
    id: 'sample-alert-2',
    timeLabel: '3:18 PM PHT',
    cameraName: 'Camera 1',
    locationLabel: 'Grower House 1, North Pen',
    behaviorType: 'prolonged_inactivity',
    trackId: 29,
    needsInspection: false,
    whereToLook: 'Bird stayed still near the north wall divider. Logged as inspected during afternoon round.'
  },
  {
    id: 'sample-alert-3',
    timeLabel: '2:54 PM PHT',
    cameraName: 'Camera 3',
    locationLabel: 'Grower House 2, Feeder Line',
    behaviorType: 'erratic_movement',
    trackId: 42,
    needsInspection: false,
    whereToLook: 'Sudden jagged path along feeder line 2. Checked by on-duty farm staff.'
  }
];

export const SAMPLE_SMS = {
  senderLabel: 'CluckSense SMS',
  timeLabel: '3:42 PM',
  message: 'CluckSense alert: Isolation on Camera 2 at 3:42 PM.',
  caption: 'Optional, and only for staff on duty. The dashboard shows full details.'
} as const;

export const FLOATING_SAMPLE_ALERT = {
  title: 'Sample alert',
  detail: 'Possible isolation · Camera 2 · 3:42 PM'
} as const;

export const STORYBOARD_STEPS: StoryboardStep[] = [
  {
    id: 'monitor',
    number: '01',
    shortTitle: 'Monitor',
    tabLabel: '01 Monitor',
    stepLabel: 'STEP 1 OF 4',
    heading: 'Cameras observe chicken activity within the pen',
    summary: 'Live pen feeds and bird count in camera view.',
    sentences: [
      'Existing house cameras stream each broiler pen directly to the CluckSense dashboard in a simple browser view.',
      'Your team can switch pens on a phone or desktop and check the live count of chickens detected in camera view.'
    ],
    diagramType: 'watch'
  },
  {
    id: 'detect',
    number: '02',
    shortTitle: 'Detect',
    tabLabel: '02 Detect',
    stepLabel: 'STEP 2 OF 4',
    heading: 'The system identifies unusual behavioral patterns',
    summary: 'Tracks flock spacing, stillness, and movement.',
    sentences: [
      'The monitoring service observes birds in camera view and tracks individuals that move differently from normal flock activity.',
      'It watches for possible isolation, prolonged inactivity, or sudden erratic movement along with a short pre-alert trail.'
    ],
    diagramType: 'flag'
  },
  {
    id: 'flag',
    number: '03',
    shortTitle: 'Flag',
    tabLabel: '03 Flag',
    stepLabel: 'STEP 3 OF 4',
    heading: 'Potentially concerning birds are highlighted',
    summary: 'Clear orange marker on dashboard and optional SMS.',
    sentences: [
      'Flagged birds appear immediately on the farm dashboard with an orange marker, camera name, and Asia/Manila timestamp.',
      'Staff who opt in and mark themselves on duty can also receive a short SMS notice pointing them to the right camera.'
    ],
    diagramType: 'alert'
  },
  {
    id: 'review',
    number: '04',
    shortTitle: 'Review',
    tabLabel: '04 Review',
    stepLabel: 'STEP 4 OF 4',
    heading: 'Farm personnel inspect flagged birds in person',
    summary: 'Physical pen verification and simple notes.',
    sentences: [
      'Farm workers use the camera label and last-known pen spot to check the flagged bird directly inside the broiler house.',
      'CluckSense provides warning indicators for closer physical inspection and never diagnoses disease or replaces veterinary care.'
    ],
    diagramType: 'check'
  }
];

export const BEHAVIOR_SPECS: BehaviorSpecCard[] = [
  {
    id: 'isolation',
    indexLabel: '01',
    monoLabel: 'BEHAVIOR 01 // ISOLATION',
    title: 'Isolation',
    description:
      'Flags a bird showing possible isolation by staying away from the main group in camera view.',
    whatCameraSees:
      'One tracked chicken stays separated in open litter space while nearby broilers gather along feeders and drinkers.',
    whatToCheck:
      'Walk to the highlighted pen area and inspect the isolated bird for posture, appetite, or signs of discomfort.'
  },
  {
    id: 'prolonged_inactivity',
    indexLabel: '02',
    monoLabel: 'BEHAVIOR 02 // PROLONGED INACTIVITY',
    title: 'Prolonged Inactivity',
    description:
      'Flags a bird showing possible prolonged inactivity by remaining still in one spot for too long.',
    whatCameraSees:
      'A single chicken stays within a tight stationary zone over consecutive tracking windows while surrounding birds move normally.',
    whatToCheck:
      'Approach calmly to see whether the bird stands and walks normally or needs closer care.'
  },
  {
    id: 'erratic_movement',
    indexLabel: '03',
    monoLabel: 'BEHAVIOR 03 // ERRATIC MOVEMENT',
    title: 'Erratic Movement',
    description:
      'Flags a bird showing possible erratic movement through sudden, sharp, or jagged paths across the floor.',
    whatCameraSees:
      'Abrupt direction changes or irregular bursts of movement stand out from smooth everyday flock motion.',
    whatToCheck:
      'Check the pen floor for disturbances, crowding, equipment noise, or a bird needing immediate physical inspection.'
  }
];

export const UNCLASSIFIED_NOTE = 'Unclassified alerts are marked for a closer look.';

export const FARM_TEAM_CARDS = [
  {
    id: 'view-only',
    stepNum: '01.',
    title: 'View-only access for staff',
    body: 'Farm staff can watch live pen streams, review alert locations, and toggle their own daily duty status without altering farm settings.',
    badgeClass: 'bg-sage'
  },
  {
    id: 'mobile-pwa',
    stepNum: '02.',
    title: 'Works on a phone, installable to the home screen',
    body: 'Designed mobile-first from 360px screens upward with large 44px touch targets and PWA home-screen install support for daily rounds.',
    badgeClass: 'bg-cream'
  },
  {
    id: 'warning-not-diagnosis',
    stepNum: '03.',
    title: 'Warning indicators, never a diagnosis',
    body: 'Every alert is a warning indicator for closer physical inspection of the pen, never a medical or veterinary diagnosis.',
    badgeClass: 'bg-warningTint'
  }
] as const;
