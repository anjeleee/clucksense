/**
 * Shared plain-language legal & research policy content for CluckSense.
 * Rendered inside LegalModal (from Landing & Sign-in) and on the standalone /terms route.
 */
export const LEGAL_TABS = [
  { id: 'terms', label: 'Terms of Service' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'collection', label: 'Notice at Collection' }
];

export const LEGAL_DOCUMENTS = {
  terms: {
    id: 'terms',
    eyebrow: 'POLICIES & RESEARCH TERMS',
    title: 'Terms of Service',
    subtitle:
      'Plain-language terms governing authorized farm access, non-diagnostic behavioral warnings, and pilot availability on CluckSense.',
    effectiveLine: 'Effective for CluckSense Pilot Deployment',
    sections: [
      {
        id: 'non-diagnostic',
        number: '01',
        title: 'Warning Indicators, Not Veterinary Diagnoses',
        paragraphs: [
          'CluckSense monitors broiler house CCTV feeds to flag behavioral warning indicators: possible isolation, prolonged inactivity, erratic movement, and unclassified behavioral anomalies.',
          'All alerts, trail plots, and notifications are strictly warning indicators to help farm teams decide where to perform closer physical inspection inside the pen. CluckSense does not diagnose poultry illnesses, prescribe treatment, or replace licensed veterinarians and manual husbandry checks.'
        ]
      },
      {
        id: 'accounts',
        number: '02',
        title: 'Authorized Multi-Farm Accounts & Roles',
        paragraphs: [
          'Access to CluckSense is restricted to authorized farm managers, farm staff, and the CluckSense research team. There is no public self-registration; accounts are issued with generic usernames and one-time temporary passwords that must be changed on first sign-in.',
          'Users agree to keep their sign-in credentials confidential and access only their assigned farm workspace. Farm staff accounts are view-only for monitoring and alerts, with permission only to toggle their own daily duty status.'
        ]
      },
      {
        id: 'availability',
        number: '03',
        title: 'Platform Scope & Service Availability',
        paragraphs: [
          'CluckSense is operated as a pilot broiler behavioral monitoring platform. Real-time video streaming, alert delivery, and SMS notifications depend on local poultry house power, CCTV hardware, internet connectivity, and cellular carrier coverage.',
          'Farm teams should continue normal on-site inspection schedules and never rely solely on automated alerts for flock welfare decisions.'
        ]
      }
    ]
  },
  privacy: {
    id: 'privacy',
    eyebrow: 'DATA PROTECTION & PRIVACY',
    title: 'Privacy Policy',
    subtitle:
      'How CluckSense encrypts sensitive credentials, scopes farm data, handles optional SMS alerts, and honors participant withdrawal.',
    effectiveLine: 'Encrypted with AES-256-GCM · Multi-Farm Scoped',
    sections: [
      {
        id: 'encryption',
        number: '01',
        title: 'Encryption & Secret Protection',
        paragraphs: [
          'Camera RTSP stream URLs and optional staff mobile numbers are encrypted at rest with AES-256-GCM on the server and are never returned in full by any API or written to logs. Saved mobile numbers appear masked (for example, 0917*****23).',
          'The web client communicates only with the CluckSense Express API over authenticated sessions. No third-party AI APIs or public database keys are exposed to the browser.'
        ]
      },
      {
        id: 'sms-alerts',
        number: '02',
        title: 'Optional On-Duty SMS Alerts',
        paragraphs: [
          'SMS alert notifications are strictly optional and delivered only to opted-in farm personnel who are marked on duty for the day, subject to per-farm daily SMS limits.',
          'SMS messages contain only the flagged behavior type, camera name, and Asia/Manila timestamp. Opt-in preferences and stored mobile numbers may be cleared at any time through the research team.'
        ]
      },
      {
        id: 'scoping',
        number: '03',
        title: 'Multi-Farm Isolation & Audit Logs',
        paragraphs: [
          'Every farm-owned camera, live count, alert, and duty record is scoped by farm ID on the server so users can never view another farm\'s monitoring data.',
          'Administrative account actions (creation, password resets, status changes, and deletions) are recorded in a researcher-only audit log.'
        ]
      },
      {
        id: 'withdrawal',
        number: '04',
        title: 'Data Retention & Participant Withdrawal',
        paragraphs: [
          'Monitoring records are retained according to the pilot monitoring schedule. Any participating farm worker or manager may withdraw from the study at any time.',
          'Upon withdrawal, the research team can permanently delete the participant\'s account, encrypted mobile number, duty assignments, active sessions, and SMS delivery logs.'
        ]
      }
    ]
  },
  collection: {
    id: 'collection',
    eyebrow: 'TRANSPARENCY AT SIGN-IN',
    title: 'Notice at Collection',
    subtitle:
      'A clear summary of the categories of operational and account information collected when using CluckSense.',
    effectiveLine: 'Collected Only for Authorized Farm Monitoring & Pilot Research',
    sections: [
      {
        id: 'account-data',
        number: '01',
        title: 'Account & Role Information',
        paragraphs: [
          'We collect your assigned generic username, role (staff, manager, or super admin), farm assignment, hashed password, and active login session timestamps to authenticate access and isolate farm workspaces.',
          'Accounts use generic identifiers rather than requiring full legal names or public email registrations.'
        ]
      },
      {
        id: 'contact-duty',
        number: '02',
        title: 'Optional Mobile Number & Daily Shift Status',
        paragraphs: [
          'If you opt in to SMS alerts, your mobile number is stored encrypted with AES-256-GCM solely to deliver behavioral warning notices while you are marked on duty.',
          'Your daily on-duty toggle records which shifts should receive SMS notices and can be switched off at any time from your phone.'
        ]
      },
      {
        id: 'pen-telemetry',
        number: '03',
        title: 'Poultry House Camera & Behavioral Telemetry',
        paragraphs: [
          'CluckSense records camera labels, encrypted RTSP stream credentials, detected chicken counts in camera view, behavioral warning timestamps (Asia/Manila time), last-known pen coordinates, and 60-second pre-alert trails.',
          'Monitoring focuses strictly on broiler chickens inside designated pens and does not perform facial recognition or collect personal biometric data.'
        ]
      }
    ]
  }
};
