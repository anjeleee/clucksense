/**
 * Plain English UI strings organized by namespace so Filipino (`fil`) translations
 * can be added cleanly without changing component markup.
 * Note: Zero em dashes in any UI copy.
 */
export const messages = {
  en: {
    app: {
      name: 'CluckSense',
      subtitle: 'Broiler Behavioral Monitoring',
      timezoneBadge: 'Asia/Manila (PHT)',
      signOut: 'Sign out',
      publicHome: 'Public home',
      userMenu: 'Account menu',
      farmLabel: 'Active farm',
      connectionLost:
        'Connection lost. Live alerts and camera updates are paused and reconnecting automatically.',
      browserOffline:
        'You are offline. Cached app shell is loaded, but live video and farm data require a connection.',
      loadingSession: 'Loading your CluckSense workspace...',
      possibleAnomaly: 'Possible anomaly, please inspect',
      nonDiagnosticNote:
        'Warning indicators for closer physical inspection, not a diagnosis.'
    },
    nav: {
      live: 'Live Monitoring',
      alerts: 'Alerts',
      history: 'Monitoring History',
      duty: 'My Duty',
      users: 'Users',
      manager: 'Manager',
      superAdmin: 'Super Admin'
    },
    roles: {
      super_admin: 'Researcher · Super Admin',
      manager: 'Farm Manager',
      staff: 'Farm Staff · View Only'
    },
    landing: {
      navHow: 'How it works',
      navFlags: 'What it flags',
      navTeams: 'For farm teams',
      signIn: 'Sign in',
      openDashboard: 'Open dashboard',
      seeHowItWorks: 'See how it works',
      heroEyebrow: 'BEHAVIOR MONITORING FOR BROILER PENS',
      heroHeadlineLead: 'See the signs.',
      heroHeadlineAccent: 'Understand your flock.',
      heroLede:
        'CluckSense helps farm teams monitor chicken behavior, identify unusual activity, and know which birds need closer attention.',
      illustrationCaption: 'Illustration with sample data, not real results.',
      thesisLine: 'A thesis project of NU Lipa students',
      disclaimer:
        'Warning indicators for closer physical inspection, not a diagnosis.'
    },
    login: {
      title: 'Sign in',
      subtitle:
        'Use the username and password from your farm manager or the research team.',
      brandTagline:
        'Camera-based behavioral warning indicators for broiler farm teams.',
      usernameLabel: 'Username',
      passwordLabel: 'Password',
      staySignedInLabel: 'Stay signed in on this phone',
      staySignedInHint:
        'On by default for staff (7 days). Off by default for managers and super admins (12 hours max for super admins).',
      showPassword: 'Show',
      hidePassword: 'Hide',
      showPasswordWarning: 'Warning: this will display your password on the screen.',
      submit: 'Sign in',
      submitting: 'Signing in...',
      missingFields: 'Enter both your username and password.',
      wrongCredentials: 'Wrong username or password. Check your spelling and try again.',
      accountLocked:
        'This account is locked for 15 minutes after 5 failed sign-in attempts. Wait a few minutes or ask an administrator to reset your password.',
      accountDisabled:
        'This account is disabled. Ask your farm manager or the research team.',
      tooManyAttempts: 'Too many sign-in attempts. Please wait a few minutes and try again.',
      serverUnreachable:
        'Cannot reach the CluckSense server right now. Check your connection and try again.',
      backToHome: 'Back to home',
      needAccountNote:
        'Forgot your password or need an account? Ask your farm manager or the research team.',
      footerDisclaimer:
        'Warning indicators for closer physical inspection, not a diagnosis.'
    },
    live: {
      title: 'Live Monitoring',
      selectCamera: 'Camera feed',
      noCamerasTitle: 'No cameras available',
      noCamerasBody: 'No active CCTV cameras have been configured for this farm yet.',
      streamStatusLabel: 'Stream status',
      streamLive: 'Stream: Live',
      streamLoading: 'Loading stream...',
      streamRetrying: 'Stream unavailable, retrying',
      retryNow: 'Retry now',
      chickensInViewLabel: 'Chickens detected in the camera view',
      activeAlertsLabel: 'Active alerts',
      allClear: 'No active warnings',
      needsInspection: 'Needs pen check',
      liveAlertPanelTitle: 'Live Alert Feed',
      liveAlertPanelEmpty: 'No behavioral warnings flagged yet for this farm.',
      inspectLink: 'View all alerts'
    },
    alerts: {
      title: 'Behavioral Alerts',
      subtitle: 'Filter warning indicators by Asia/Manila date, camera, and behavior type.',
      dateLabel: 'Date (PHT)',
      cameraLabel: 'Camera',
      allCameras: 'All farm cameras',
      behaviorLabel: 'Behavior type',
      allBehaviors: 'All behavior types',
      applyFilters: 'Apply filters',
      resetFilters: 'Reset',
      emptyTitle: 'No matching alerts',
      emptyBody: 'No behavioral warning indicators match your selected filters.',
      lastKnownLocation: 'Last-known location',
      inspectTrail: 'View details',
      prevPage: 'Previous',
      nextPage: 'Next'
    },
    history: {
      title: 'Monitoring History',
      subtitle: 'Review alert counts across behavior types, dates, hours, and cameras.',
      farmFilterLabel: 'Farm',
      allFarms: 'All farms',
      fromDateLabel: 'From date (PHT)',
      toDateLabel: 'To date (PHT)',
      cameraFilterLabel: 'Camera',
      allCameras: 'All cameras',
      applyFilters: 'Apply filters',
      resetFilters: 'Reset',
      exportCsv: 'Export CSV',
      exportingCsv: 'Exporting...',
      byTypeTitle: 'Alerts by Behavior Type',
      byTypeCaption: 'Shows how many alerts appeared for each behavior type.',
      perDayTitle: 'Alerts per Day (Asia/Manila)',
      perDayCaption: 'Shows how many alerts appeared on each calendar day in Asia/Manila time.',
      perHourTitle: 'Alerts per Hour of Day (Asia/Manila)',
      perHourCaption:
        'Shows how many alerts appeared during each hour of the day in Asia/Manila time.',
      byCameraTitle: 'Alerts by Camera',
      byCameraCaption:
        'Shows how many alerts came from each camera, along with total SMS status counts.',
      smsSent: 'SMS sent',
      smsFailed: 'SMS failed',
      smsSkipped: 'SMS skipped'
    },
    duty: {
      title: 'My Duty & SMS',
      subtitle:
        'Set whether you are on duty today (Asia/Manila) and manage your optional SMS alert preferences.',
      toggleLabel: 'I am on duty today',
      statusOnDuty: 'On duty today',
      statusOffDuty: 'Off duty today',
      smsInfoTitle: 'What SMS alerts contain',
      smsInfoBody:
        'When a behavioral warning indicator is detected on your farm, CluckSense sends a short plain-text SMS to eligible opted-in on-duty personnel up to the farm daily limit. Each message includes the farm name, camera location, behavior type (such as isolation or prolonged inactivity), detection time in Asia/Manila time, and a reminder that it is a possible anomaly for physical pen inspection, never a disease diagnosis.',
      superAdminNote:
        'Super Admin researcher accounts are not bound to a single farm and do not have a personal farm duty toggle.'
    },
    users: {
      title: 'Users & Accounts',
      superAdminSubtitle:
        'Create farms, manage manager and staff accounts, register masked mobile numbers, and inspect the audit log.',
      managerSubtitle:
        'Review view-only staff accounts assigned to your farm.',
      usernameHint: 'Use a generic username such as staff01. Do not use real names.',
      managerCreationDisabled:
        'Staff account creation is turned off for your farm. Ask the research team to create accounts or enable manager staff creation.',
      maskedNotice:
        'Mobile numbers are encrypted at rest (AES-256-GCM) and shown masked after saving, never readable in full.'
    },
    manager: {
      title: 'Farm Management',
      subtitle: 'Manage your farm cameras, view-only staff accounts, and daily duty roster.',
      camerasTab: 'Cameras',
      staffTab: 'Staff Accounts',
      rosterTab: 'Duty Roster',
      testConnection: 'Test connection',
      testingConnection: 'Testing...',
      addCamera: 'Add camera',
      addStaff: 'Add staff account'
    },
    superAdmin: {
      title: 'Super Admin',
      subtitle:
        'Manage farms, manager and staff accounts, and encrypted mobile numbers with SMS opt-in.',
      farmsTab: 'Farms',
      accountsTab: 'Accounts & SMS Opt-In',
      addFarm: 'Add farm',
      addAccount: 'Add account',
      maskedNotice:
        'Mobile numbers are encrypted at rest (AES-256-GCM) and shown masked after saving, never readable in full.'
    }
  },
  fil: {}
};
