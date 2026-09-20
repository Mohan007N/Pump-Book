// src/services/i18n.ts — Multi-Language Localization Engine (English, Tamil, Kannada, Telugu)
import { useState, useEffect } from 'react';

export type LanguageCode = 'en' | 'ta' | 'kn' | 'te';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  flagEmoji: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', flagEmoji: '🌐' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', flagEmoji: '🇮🇳' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', flagEmoji: '🇮🇳' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', flagEmoji: '🇮🇳' },
];

const STORAGE_KEY = 'fuelslot_selected_language';

const translations: Record<LanguageCode, Record<string, string>> = {
  en: {
    // Nav & Common
    home: 'Home',
    pumps: 'Pumps',
    radar: 'Radar',
    bookings: 'My Passes',
    wallet: 'Pass',
    profile: 'Profile',
    notifications: 'Alerts',
    signIn: 'Sign In',
    signOut: 'Sign Out',
    changeLanguage: 'Language',
    viewAll: 'View All',
    available: 'Available',
    callSupport: 'Call Support',
    helpdeskNumber: '+91 1800 425 3835',

    // Hero & Dashboard
    goodMorning: 'Good morning',
    goodAfternoon: 'Good afternoon',
    goodEvening: 'Good evening',
    expressReservation: 'Forecourt Express Bay Reservation',
    dashboardSubtitle: 'Reserve a dedicated fuel bay in advance, pay online, and drive straight through without waiting.',
    searchPlaceholder: 'Search pump station, brand (HP, IndianOil, Shell, BPCL), or area...',
    selectedArea: 'Selected Area',

    // Quick Action Cards
    quickActions: 'Quick 1-Tap Actions',
    bookSlot: 'Book Fuel Slot',
    bookSlotDesc: 'Select station & reserve a 15-min bay window',
    nearbyStations: 'Nearby Pumps on Radar',
    nearbyStationsDesc: 'See stations within 5km & real-time bay status',
    myPass: 'My Slot Boarding Pass',
    myPassDesc: 'Show QR code to attendant for express entry',
    helpline: 'Forecourt Attendant Help',
    helplineDesc: 'Emergency toll-free assistance at any station',

    // Active Pass Banner
    activePassTitle: 'Active Boarding Pass Ready',
    activePassDesc: 'Your express bay is reserved. Show this pass on arrival.',
    showQr: 'Show QR Pass to Attendant',
    bayAssigned: 'Assigned Bay',

    // Live Rates & Highlights
    liveRates: 'Live Fuel Rates (Chennai Hub)',
    petrol: 'Petrol',
    diesel: 'Diesel',
    premium: 'Power / Speed',
    cng: 'CNG Fuel',
    ev: 'EV Charging',
    perLitre: '/ Litre',

    // 3 Simple Steps
    howItWorks: 'How FuelSlot Works in 3 Simple Steps',
    step1Title: '1. Pick Station & Slot',
    step1Desc: 'Choose your preferred station, fuel type, and 15-minute slot window.',
    step2Title: '2. Drive Into Express Bay',
    step2Desc: 'Drive directly to the dedicated FuelSlot bay. Skip the long street queues.',
    step3Title: '3. Scan QR & Fuel Up',
    step3Desc: 'Attendant scans your digital pass. Auto-refund credited if meter stops early.',

    // Mobile Login
    mobileLogin: 'Mobile OTP Login',
    enterMobile: 'Enter Mobile Number',
    mobilePlaceholder: '98765 43210',
    mobileDesc: 'We will send a 6-digit verification code to your phone.',
    sendOtp: 'Send Verification Code',
    enterOtp: 'Enter 6-Digit OTP',
    fullName: 'Your Full Name (for fuel receipts)',
    fullNamePlaceholder: 'e.g. Arun Prakash',
    verifyOtp: 'Verify & Start Fueling',
    resendOtp: 'Resend Code',
    demoHelper: 'Demo Verification Code',
    instantFill: 'Instant Demo Fill',
    anyDeviceLogin: 'Log in anytime from any phone or computer',
    activeUser: 'Logged In As',

    // Station Card
    open24Hours: '24 Hours Open',
    approxTime: 'Service Time',
    slotsLeft: 'slots available',
    reserveNow: 'Reserve Slot',
    distanceKm: 'km away',
  },

  ta: {
    // Nav & Common
    home: 'முகப்பு',
    pumps: 'பங்குகள்',
    radar: 'ரேடார்',
    bookings: 'முன்பதிவுகள்',
    wallet: 'பாஸ்',
    profile: 'சுயவிவரம்',
    notifications: 'அறிவிப்புகள்',
    signIn: 'உள்நுழைக',
    signOut: 'வெளியேறு',
    changeLanguage: 'மொழி',
    viewAll: 'அனைத்தும்',
    available: 'கிடைக்கிறது',
    callSupport: 'உதவி அழைக்க',
    helpdeskNumber: '+91 1800 425 3835',

    // Hero & Dashboard
    goodMorning: 'காலை வணக்கம்',
    goodAfternoon: 'மதிய வணக்கம்',
    goodEvening: 'மாலை வணக்கம்',
    expressReservation: 'முன்வரிசை விரைவு எரிபொருள் பதிவு',
    dashboardSubtitle: 'முன்கூட்டியே பிரத்யேக எரிபொருள் பாதையை பதிவு செய்து, வரிசையில் நிற்காமல் நேரடியாக நிரப்புங்கள்.',
    searchPlaceholder: 'பெட்ரோல் பங்க், பிராண்ட் (HP, IndianOil, BPCL, Shell) அல்லது பகுதி...',
    selectedArea: 'தேர்ந்தெடுக்கப்பட்ட பகுதி',

    // Quick Action Cards
    quickActions: 'விரைவு சேவைகள்',
    bookSlot: 'எரிபொருள் நேரம் பதிவு செய்க',
    bookSlotDesc: 'நிலையம் & 15 நிமிட நேரத்தை தேர்வுசெய்க',
    nearbyStations: 'அருகிலுள்ள பங்குகள் (ரேடார்)',
    nearbyStationsDesc: '5 கி.மீ தூரத்திலுள்ள பங்குகள் & நிலை',
    myPass: 'என் QR போர்டிங் பாஸ்',
    myPassDesc: 'ஊழியரிடம் காட்டி உடனடியாக நிரப்பவும்',
    helpline: 'நிலைய உதவி மையம்',
    helplineDesc: 'எந்த நேரத்திலும் அவசர உதவி',

    // Active Pass Banner
    activePassTitle: 'செயலில் உள்ள போர்டிங் பாஸ் தயார்',
    activePassDesc: 'உங்கள் விரைவு பாதை ஒதுக்கப்பட்டுள்ளது. நிலையத்திற்கு சென்றதும் காட்டவும்.',
    showQr: 'ஊழியரிடம் QR பாஸைக் காட்டு',
    bayAssigned: 'ஒதுக்கப்பட்ட பாதை',

    // Live Rates & Highlights
    liveRates: 'நேரலை எரிபொருள் விலைகள் (சென்னை)',
    petrol: 'பெட்ரோல்',
    diesel: 'டீசல்',
    premium: 'பவர் / பிரீமியம்',
    cng: 'சி.என்.ஜி',
    ev: 'மின்சார வாகனம் (EV)',
    perLitre: '/ லிட்டர்',

    // 3 Simple Steps
    howItWorks: 'பயன்படுத்தும் 3 எளிய வழிகள்',
    step1Title: '1. நிலையம் & நேரம் தேர்வு செய்க',
    step1Desc: 'உங்கள் எரிபொருள் வகை மற்றும் 15 நிமிட நேரத்தை தேர்ந்தெடுக்கவும்.',
    step2Title: '2. விரைவு பாதைக்கு செல்லவும்',
    step2Desc: 'நீண்ட வரிசையைத் தவிர்த்து, FuelSlot விரைவுப் பாதைக்குச் செல்லுங்கள்.',
    step3Title: '3. QR ஸ்கேன் செய்து நிரப்பவும்',
    step3Desc: 'ஊழியர் ஸ்கேன் செய்து நிரப்புவார். மீதித் தொகை உடனே வங்கிக் கணக்கிற்கு வரும்.',

    // Mobile Login
    mobileLogin: 'மொபைல் OTP உள்நுழைவு',
    enterMobile: 'மொபைல் எண் உள்ளிடுக',
    mobilePlaceholder: '98765 43210',
    mobileDesc: 'உங்கள் மொபைல் எண்ணிற்கு 6 இலக்க சரிபார்ப்புக் குறியீடு அனுப்பப்படும்.',
    sendOtp: 'OTP குறியீடு அனுப்புக',
    enterOtp: '6 இலக்க OTP உள்ளிடுக',
    fullName: 'உங்கள் முழுப் பெயர் (ரசீதுக்கு)',
    fullNamePlaceholder: 'உ.ம். அருண் பிரகாஷ்',
    verifyOtp: 'சரிபார்த்து தொடங்குக',
    resendOtp: 'மீண்டும் OTP அனுப்புக',
    demoHelper: 'டெமோ OTP குறியீடு',
    instantFill: 'தானாக நிரப்புக',
    anyDeviceLogin: 'எந்த போனிலும் கணினியிலும் உடனடியாக உள்நுழையலாம்',
    activeUser: 'உள்நுழைந்துள்ள நபர்',

    // Station Card
    open24Hours: '24 மணி நேரமும் திறந்திருக்கும்',
    approxTime: 'சேவை நேரம்',
    slotsLeft: 'இடங்கள் உள்ளன',
    reserveNow: 'முன்பதிவு செய்க',
    distanceKm: 'கி.மீ தூரம்',
  },

  kn: {
    // Nav & Common
    home: 'ಮುಖಪುಟ',
    pumps: 'ಬಂಕ್‌ಗಳು',
    radar: 'ರೇಡಾರ್',
    bookings: 'ಬುಕಿಂಗ್‌ಗಳು',
    wallet: 'ಪಾಸ್',
    profile: 'ಪ್ರೊಫೈಲ್',
    notifications: 'ಅಧಿಸೂಚನೆಗಳು',
    signIn: 'ಸೈನ್ ಇನ್',
    signOut: 'ಸೈನ್ ಔಟ್',
    changeLanguage: 'ಭಾಷೆ',
    viewAll: 'ಎಲ್ಲವನ್ನೂ ವೀಕ್ಷಿಸಿ',
    available: 'ಲಭ್ಯವಿದೆ',
    callSupport: 'ಸಹಾಯಕ್ಕೆ ಕರೆ ಮಾಡಿ',
    helpdeskNumber: '+91 1800 425 3835',

    // Hero & Dashboard
    goodMorning: 'ಶುಭೋದಯ',
    goodAfternoon: 'ಶುಭ ಮಧ್ಯಾಹ್ನ',
    goodEvening: 'ಶುಭ ಸಂಜೆ',
    expressReservation: 'ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಇಂಧನ ಬೇ ಕಾಯ್ದಿರಿಸುವಿಕೆ',
    dashboardSubtitle: 'ಮುಂಚಿತವಾಗಿ ಮೀಸಲಾದ ಇಂಧನ ಬೇ ಬುಕ್ ಮಾಡಿ, ಸರದಿಯಲ್ಲಿ ನಿಲ್ಲದೆ ಸುಲಭವಾಗಿ ಇಂಧನ ತುಂಬಿಸಿಕೊಳ್ಳಿ.',
    searchPlaceholder: 'ಇಂಧನ ಬಂಕ್, ಬ್ರ್ಯಾಂಡ್ (HP, IndianOil, Shell, BPCL) ಅಥವಾ ಪ್ರದೇಶ ಹುಡುಕಿ...',
    selectedArea: 'ಆಯ್ದ ಪ್ರದೇಶ',

    // Quick Action Cards
    quickActions: 'ತ್ವರಿತ ಸೇವೆಗಳು',
    bookSlot: 'ಇಂಧನ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ',
    bookSlotDesc: 'ನಿಲ್ದಾಣ & 15 ನಿಮಿಷಗಳ ಸಮಯ ಆಯ್ಕೆಮಾಡಿ',
    nearbyStations: 'ಹತ್ತಿರದ ಬಂಕ್‌ಗಳು (ರೇಡಾರ್)',
    nearbyStationsDesc: '5 ಕಿ.ಮೀ ವ್ಯಾಪ್ತಿಯ ಬಂಕ್‌ಗಳು & ಲಭ್ಯತೆ',
    myPass: 'ನನ್ನ QR ಬೋರ್ಡಿಂಗ್ ಪಾಸ್',
    myPassDesc: 'ತಕ್ಷಣ ಇಂಧನ ತುಂಬಿಸಲು ಸಿಬ್ಬಂದಿಗೆ ತೋರಿಸಿ',
    helpline: 'ನಿಲ್ದಾಣ ಸಹಾಯವಾಣಿ',
    helplineDesc: 'ಯಾವುದೇ ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ ನೆರವು',

    // Active Pass Banner
    activePassTitle: 'ಸಕ್ರಿಯ ಬೋರ್ಡಿಂಗ್ ಪಾಸ್ ಸಿದ್ಧವಾಗಿದೆ',
    activePassDesc: 'ನಿಮ್ಮ ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಬೇ ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ. ತಲುಪಿದ ತಕ್ಷಣ ತೋರಿಸಿ.',
    showQr: 'ಸಿಬ್ಬಂದಿಗೆ QR ಪಾಸ್ ತೋರಿಸಿ',
    bayAssigned: 'ನಿಯೋಜಿತ ಬೇ',

    // Live Rates & Highlights
    liveRates: 'ಲೈವ್ ಇಂಧನ ದರಗಳು (ಚೆನ್ನೈ)',
    petrol: 'ಪೆಟ್ರೋಲ್',
    diesel: 'ಡೀಸೆಲ್',
    premium: 'ಪವರ್ / ಪ್ರೀಮಿಯಂ',
    cng: 'ಸಿಎನ್‌ಜಿ',
    ev: 'ಇವಿ ಚಾರ್ಜಿಂಗ್',
    perLitre: '/ ಲೀಟರ್',

    // 3 Simple Steps
    howItWorks: '3 ಸರಳ ಹಂತಗಳಲ್ಲಿ FuelSlot ಹೇಗೆ ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತದೆ',
    step1Title: '1. ನಿಲ್ದಾಣ & ಸ್ಲಾಟ್ ಆರಿಸಿ',
    step1Desc: 'ನಿಮ್ಮ ಇಂಧನ ಪ್ರಕಾರ ಮತ್ತು 15 ನಿಮಿಷಗಳ ಸ್ಲಾಟ್ ಆಯ್ಕೆಮಾಡಿ.',
    step2Title: '2. ಎಕ್ಸ್‌ಪ್ರೆಸ್ ಲೇನ್‌ಗೆ ಚಾಲನೆ ಮಾಡಿ',
    step2Desc: 'ಸಾಮಾನ್ಯ ಸರದಿಯನ್ನು ತಪ್ಪಿಸಿ ನೇರವಾಗಿ ಮೀಸಲಾದ ಲೇನ್‌ಗೆ ಹೋಗಿ.',
    step3Title: '3. QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಇಂಧನ ತುಂಬಿಸಿ',
    step3Desc: 'ಸಿಬ್ಬಂದಿ ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತಾರೆ. ಉಳಿದ ಹಣ ತಕ್ಷಣ ವಾಪಸ್ ಬರುತ್ತದೆ.',

    // Mobile Login
    mobileLogin: 'ಮೊಬೈಲ್ OTP ಲಾಗಿನ್',
    enterMobile: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ',
    mobilePlaceholder: '98765 43210',
    mobileDesc: 'ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಗೆ 6 ಅಂಕಿಯ ಪರಿಶೀಲನಾ ಕೋಡ್ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
    sendOtp: 'OTP ಕಳುಹಿಸಿ',
    enterOtp: '6 ಅಂಕಿಯ OTP ನಮೂದಿಸಿ',
    fullName: 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು (ರಸೀದಿಗಾಗಿ)',
    fullNamePlaceholder: 'ಉದಾ: ಅರುಣ್ ಪ್ರಕಾಶ್',
    verifyOtp: 'ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಪ್ರಾರಂಭಿಸಿ',
    resendOtp: 'ಮತ್ತೆ OTP ಕಳುಹಿಸಿ',
    demoHelper: 'ಡೆಮೊ OTP ಕೋಡ್',
    instantFill: 'ಸ್ವಯಂ ಭರ್ತಿ',
    anyDeviceLogin: 'ಯಾವುದೇ ಮೊಬೈಲ್ ಅಥವಾ ಕಂಪ್ಯೂಟರ್‌ನಿಂದ ತಕ್ಷಣ ಲಾಗಿನ್ ಆಗಿ',
    activeUser: 'ಲಾಗಿನ್ ಆಗಿರುವ ಬಳಕೆದಾರ',

    // Station Card
    open24Hours: '24 ಗಂಟೆ ತೆರೆದಿರುತ್ತದೆ',
    approxTime: 'ಸೇವಾ ಸಮಯ',
    slotsLeft: 'ಸ್ಲಾಟ್‌ಗಳು ಲಭ್ಯವಿವೆ',
    reserveNow: 'ಈಗಲೇ ಕಾಯ್ದಿರಿಸಿ',
    distanceKm: 'ಕಿ.ಮೀ ದೂರ',
  },

  te: {
    // Nav & Common
    home: 'హోమ్',
    pumps: 'బంకులు',
    radar: 'రాడార్',
    bookings: 'బుకింగ్‌లు',
    wallet: 'పాస్',
    profile: 'ప్రొఫైల్',
    notifications: 'నోటిఫికేషన్‌లు',
    signIn: 'సైన్ ఇన్',
    signOut: 'సైన్ అవుట్',
    changeLanguage: 'భాష',
    viewAll: 'అన్నీ చూడండి',
    available: 'అందుబాటులో ఉంది',
    callSupport: 'సహాయం కోసం కాల్ చేయండి',
    helpdeskNumber: '+91 1800 425 3835',

    // Hero & Dashboard
    goodMorning: 'శుభోదయం',
    goodAfternoon: 'శుభ మధ్యాహ్నం',
    goodEvening: 'శుభ సాయంత్రం',
    expressReservation: 'ఎక్స్‌ప్రెస్ ఇంధన బే రిజర్వేషన్',
    dashboardSubtitle: 'ముందుగానే ప్రత్యేక ఇంధన బే బుక్ చేసుకోండి, క్యూలో నిలబడకుండా నేరుగా ఇంధనం నింపుకోండి.',
    searchPlaceholder: 'పెట్రోల్ బంక్, బ్రాండ్ (HP, IndianOil, Shell, BPCL) లేదా ప్రాంతాన్ని వెతకండి...',
    selectedArea: 'ఎంచుకున్న ప్రాంతం',

    // Quick Action Cards
    quickActions: 'శీఘ్ర సేవలు',
    bookSlot: 'ఇంధన స్లాట్ బుక్ చేయండి',
    bookSlotDesc: 'స్టేషన్ & 15 నిమిషాల సమయం ఎంచుకోండి',
    nearbyStations: 'సమీప బంకులు (రాడార్)',
    nearbyStationsDesc: '5 కి.మీ పరిధిలోని బంకులు & లభ్యత',
    myPass: 'నా QR బోర్డింగ్ పాస్',
    myPassDesc: 'వెంటనే ఇంధనం నింపడానికి సిబ్బందికి చూపించండి',
    helpline: 'స్టేషన్ సహాయవాణి',
    helplineDesc: 'ఏ అత్యవసర పరిస్థితుల్లోనైనా సాయం',

    // Active Pass Banner
    activePassTitle: 'యాక్టివ్ బోర్డింగ్ పాస్ సిద్ధంగా ఉంది',
    activePassDesc: 'మీ ఎక్స్‌ప్రెస్ బే రిజర్వ్ చేయబడింది. అక్కడికి వెళ్ళిన వెంటనే చూపించండి.',
    showQr: 'సిబ్బందికి QR పాస్ చూపించండి',
    bayAssigned: 'కేటాయించిన బే',

    // Live Rates & Highlights
    liveRates: 'లైవ్ ఇంధన ధరలు (చెన్నై)',
    petrol: 'పెట్రోల్',
    diesel: 'డీజిల్',
    premium: 'పవర్ / ప్రీమియం',
    cng: 'సిఎన్‌జి',
    ev: 'ఈవీ ఛార్జింగ్',
    perLitre: '/ లీటరు',

    // 3 Simple Steps
    howItWorks: '3 సులభమైన దశల్లో FuelSlot ఎలా పనిచేస్తుంది',
    step1Title: '1. స్టేషన్ & స్లాట్ ఎంచుకోండి',
    step1Desc: 'మీ ఇంధన రకం మరియు 15 నిమిషాల సమయాన్ని ఎంచుకోండి.',
    step2Title: '2. ఎక్స్‌ప్రెస్ లేన్‌కు వెళ్లండి',
    step2Desc: 'సాధారణ ట్రాఫిక్ క్యూలను దాటి మీ రిజర్వ్ చేసిన లేన్‌కు వెళ్లండి.',
    step3Title: '3. QR స్కాన్ చేసి ఇంధనం నింపండి',
    step3Desc: 'సిబ్బంది స్కాన్ చేస్తారు. మిగిలిన మొత్తం తక్షణమే ఖాతాకు రిఫండ్ అవుతుంది.',

    // Mobile Login
    mobileLogin: 'మొబైల్ OTP లాగిన్',
    enterMobile: 'మొబైల్ నంబర్ నమోదు చేయండి',
    mobilePlaceholder: '98765 43210',
    mobileDesc: 'మీ మొబైల్ నంబర్‌కు 6 అంకెల ధృవీకరణ కోడ్ పంపబడుతుంది.',
    sendOtp: 'OTP పంపండి',
    enterOtp: '6 అంకెల OTP నమోదు చేయండి',
    fullName: 'మీ పూర్తి పేరు (రశీదు కోసం)',
    fullNamePlaceholder: 'ఉదా: అరుణ్ ప్రకాష్',
    verifyOtp: 'ధృవీకరించి ప్రారంభించండి',
    resendOtp: 'మళ్లీ OTP పంపండి',
    demoHelper: 'డెమో OTP కోడ్',
    instantFill: 'ఆటో ఫిల్',
    anyDeviceLogin: 'ఏ ఫోన్ లేదా కంప్యూటర్ నుండి అయినా తక్షణమే లాగిన్ అవ్వండి',
    activeUser: 'లాగిన్ అయిన యూజర్',

    // Station Card
    open24Hours: '24 గంటలు తెరిచి ఉంటుంది',
    approxTime: 'సర్వీస్ సమయం',
    slotsLeft: 'స్లాట్‌లు అందుబాటులో ఉన్నాయి',
    reserveNow: 'ఇప్పుడే బుక్ చేయండి',
    distanceKm: 'కి.మీ దూరం',
  },
};

type LanguageSubscriber = (lang: LanguageCode) => void;
const subscribers = new Set<LanguageSubscriber>();

let currentLanguage: LanguageCode = (() => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_KEY) as LanguageCode;
    if (saved && ['en', 'ta', 'kn', 'te'].includes(saved)) {
      return saved;
    }
  }
  return 'en';
})();

export const i18n = {
  getLanguage(): LanguageCode {
    return currentLanguage;
  },

  setLanguage(lang: LanguageCode) {
    if (currentLanguage !== lang) {
      currentLanguage = lang;
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, lang);
      }
      subscribers.forEach(cb => cb(lang));
    }
  },

  t(key: string, defaultText?: string): string {
    const dict = translations[currentLanguage] || translations.en;
    return dict[key] || translations.en[key] || defaultText || key;
  },

  subscribe(callback: LanguageSubscriber): () => void {
    subscribers.add(callback);
    return () => {
      subscribers.delete(callback);
    };
  },
};

export function useTranslation() {
  const [lang, setLang] = useState<LanguageCode>(i18n.getLanguage());

  useEffect(() => {
    return i18n.subscribe(setLang);
  }, []);

  return {
    t: (key: string, defaultText?: string) => i18n.t(key, defaultText),
    currentLanguage: lang,
    setLanguage: (newLang: LanguageCode) => i18n.setLanguage(newLang),
    languages: LANGUAGES,
  };
}
