import assert from 'node:assert/strict';
import test from 'node:test';
import { handleConversationTurn } from './conversationService';
import { extractGrievanceLocally } from './localCivicNlp';
import { formatTrackingIdForSpeech, normalizeTextForHindiSpeech } from './ttsService';
import type { GrievanceRecord } from '../types';

test('extractGrievanceLocally fully understands pure Devanagari Hindi speech', () => {
  const res = extractGrievanceLocally({
    transcript: 'सेक्टर 5 मंदिर वाली गली में तीन दिन से गंदा पानी आ रहा है। मेरा नाम राजेश शर्मा है।',
    profile: null,
  });

  assert.equal(res.category, 'Water Supply');
  assert.equal(res.department, 'Municipal Jal Board');
  assert.equal(res.location_missing, false);
  assert.ok(res.location.includes('सेक्टर 5'), `Expected Sector 5 in "${res.location}"`);
  assert.equal(res.duration, '3 days');
  assert.equal(res.citizen_name, 'राजेश शर्मा');
  assert.equal(res.urgency, 'High');
});

test('normalizeTextForHindiSpeech formats tracking IDs and abbreviations for pure Hindi pronunciation', () => {
  const spokenId = formatTrackingIdForSpeech('V2W-2026-4821', 'hi');
  assert.ok(spokenId.includes('वी टू डब्ल्यू'));
  assert.ok(spokenId.includes('दो हज़ार छब्बीस'));
  assert.ok(spokenId.includes('चार आठ दो एक'));

  const normalized = normalizeTextForHindiSpeech(
    'Voice2Ward शिकायत V2W-2026-4821 Municipal Jal Board को भेजी गई।',
  );
  assert.ok(normalized.includes('वॉइस टू वार्ड'));
  assert.ok(normalized.includes('नगर जल बोर्ड'));
  assert.ok(!normalized.includes('V2W-2026-4821'));
});

test('2-way conversation handles greeting, progressive slot filling, voice edit, and spoken dispatch', async () => {
  const skippedProfile = {
    fullName: '',
    phone: '',
    profileCompleted: false,
    profileSkipped: true,
    location: null,
  };

  // Turn 1: Greeting
  const t1 = await handleConversationTurn({
    userMessage: 'नमस्ते',
    language: 'hi',
    userProfile: skippedProfile,
  });
  assert.equal(t1.intent, 'greeting');
  assert.equal(t1.shouldReopenMic, true);
  assert.ok(/[\u0900-\u097F]/.test(t1.reply_spoken_hi));

  // Turn 2: Issue without location -> asks location naturally in Devanagari
  const t2 = await handleConversationTurn({
    userMessage: 'हमारे यहाँ सुबह से बिजली का ट्रांसफार्मर खराब हो गया है',
    language: 'hi',
    draftComplaint: t1.draftComplaint,
    userProfile: skippedProfile,
  });
  assert.equal(t2.intent, 'ask_location');
  assert.equal(t2.expects, 'location');
  assert.equal(t2.extraction, null);

  // Turn 3: Spoken location in Devanagari -> asks name because profile was skipped
  const t3 = await handleConversationTurn({
    userMessage: 'जोधपुर के सरदारपुरा में',
    language: 'hi',
    draftComplaint: t2.draftComplaint,
    userProfile: skippedProfile,
  });
  assert.equal(t3.intent, 'ask_name');
  assert.equal(t3.expects, 'name');
  assert.ok(/सरदारपुरा|Sardarpura/i.test(t3.draftComplaint.locationText || ''));

  // Turn 4: Spoken name -> builds full ExtractionResult and asks for confirmation
  const t4 = await handleConversationTurn({
    userMessage: 'मेरा नाम अमित शर्मा है',
    language: 'hi',
    draftComplaint: t3.draftComplaint,
    userProfile: skippedProfile,
  });
  assert.equal(t4.intent, 'ready_for_confirmation');
  assert.equal(t4.expects, 'confirmation');
  assert.ok(t4.extraction);
  assert.equal(t4.extraction?.citizen_name, 'अमित शर्मा');
  assert.equal(t4.extraction?.category, 'Electricity');

  // Turn 5: Voice-driven inline edit ("जगह बदलकर शास्त्री नगर जोधपुर कर दो")
  const t5 = await handleConversationTurn({
    userMessage: 'जगह बदलकर शास्त्री नगर जोधपुर कर दो',
    language: 'hi',
    draftComplaint: t4.draftComplaint,
    userProfile: skippedProfile,
  });
  assert.equal(t5.intent, 'field_patched');
  assert.equal(t5.expects, 'confirmation');
  assert.ok(/शास्त्री नगर|Shastri Nagar/i.test(t5.extraction?.location || ''));
  assert.equal(t5.extraction?.citizen_name, 'अमित शर्मा'); // Preserved!

  // Turn 6: Spoken confirmation ("हाँ भेज दो") -> triggers dispatch
  const t6 = await handleConversationTurn({
    userMessage: 'हाँ भेज दो',
    language: 'hi',
    draftComplaint: t5.draftComplaint,
    userProfile: skippedProfile,
  });
  assert.equal(t6.intent, 'dispatch_confirmed');
  assert.equal(t6.shouldDispatch, true);
});

test('2-way conversation answers voice-driven status checks from SQL records in pure Devanagari', async () => {
  const mockRecord = {
    id: 'grv_1',
    trackingId: 'V2W-2026-4821',
    userId: 'usr_demo',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    escalationDate: new Date(Date.now() + 5 * 86400000).toISOString(),
    status: 'Officer Assigned',
    rawTranscript: 'test',
    cleanedTranscript: 'test',
    cleanupNotes: [],
    citizenName: 'Rajesh Kumar',
    citizenPhone: '+91 98765 43210',
    category: 'Water Supply',
    department: 'Municipal Jal Board',
    authorityEndpoint: 'https://grievance.jalboard.gov.in/api/v1/tickets',
    location: 'Sector 5, Jodhpur',
    ward: 'Ward 12',
    landmark: 'Mandir',
    gpsCoordinates: null,
    duration: '3 days',
    urgency: 'High',
    cleanedSummaryEn: 'Water issue',
    cleanedSummaryHi: 'पानी की समस्या',
    formalLetterEn: 'Letter',
    formalLetterHi: 'पत्र',
    assignedOfficer: 'Shri A. K. Verma (AE, Ward 12)',
    engineUsed: 'local-civic-nlp',
    voiceTierUsed: 'Browser',
    timeline: [],
    dispatchLog: {
      endpoint: '',
      method: 'POST',
      dispatchedAt: '',
      httpStatus: 201,
      authorityRefCode: 'REF',
      assignedOfficer: 'Shri A. K. Verma (AE, Ward 12)',
      expectedSlaHours: 24,
      requestPayload: {},
      responseBody: {},
    },
  } as GrievanceRecord;

  const statusTurn = await handleConversationTurn({
    userMessage: 'मेरी शिकायत का स्टेटस क्या है?',
    language: 'hi',
    recentGrievances: [mockRecord],
  });

  assert.equal(statusTurn.intent, 'status_check');
  assert.ok(statusTurn.reply_display_hi.includes('V2W-2026-4821'));
  assert.ok(statusTurn.reply_spoken_hi.includes('वी टू डब्ल्यू'));
  assert.ok(statusTurn.reply_spoken_hi.includes('Shri A. K. Verma'));
});

test('2-way conversation resolves self-corrections before extracting location (Sector 4 -> Sector 5)', async () => {
  const turn = await handleConversationTurn({
    userMessage:
      'Arre mera naam Rajesh Sharma hai, Sector 4... nahi nahi, Sector 5 ke Mandir wali gali mein teen din se ganda paani aa raha hai!',
    language: 'hi',
  });
  assert.equal(turn.intent, 'ready_for_confirmation');
  assert.ok(turn.extraction);
  assert.ok(turn.extraction?.location.includes('Sector 5'));
  assert.ok(
    !turn.extraction?.location.includes('Sector 4'),
    `Expected Sector 4 to be removed, got "${turn.extraction?.location}"`,
  );
});

test('Human call flow: empathetic Hindi water issue -> Jodhpur geocoding -> mid-call Shastri Nagar correction -> dispatch -> voice PDF download', async () => {
  const noLocProfile = {
    fullName: 'Rajesh Sharma',
    phone: '+91 98765 43210',
    profileCompleted: false,
    profileSkipped: false,
    location: null,
  };

  // Turn 1: Natural Hindi complaint without location -> empathetic Hindi question
  const t1 = await handleConversationTurn({
    userMessage: 'भाई तीन दिन से हमारी गली में गंदा पानी आ रहा है',
    language: 'hi',
    userProfile: noLocProfile,
  });
  assert.equal(t1.emotion, 'empathetic');
  assert.equal(t1.stage, 'gathering_location');
  assert.ok(t1.spoken_reply.includes('गंदा पानी'));
  assert.ok(t1.suggested_human_replies.length >= 2);

  // Turn 2: Spoken Jodhpur Sardarpura -> background geocodes coordinates & prepares review card
  const t2 = await handleConversationTurn({
    userMessage: 'जोधपुर के सरदारपुरा में',
    language: 'hi',
    draftComplaint: t1.draftComplaint,
    userProfile: noLocProfile,
  });
  assert.equal(t2.is_ready_to_confirm, true);
  assert.equal(t2.ui_action.type, 'OPEN_REVIEW_CARD');
  assert.ok(t2.draft_updates.gps_coordinates, 'Expected automatic geocoded coordinates for Sardarpura, Jodhpur');
  assert.ok(/Sardarpura|सरदारपुरा/i.test(t2.extraction?.location || ''));

  // Turn 3: Real human mid-call correction -> updates ONLY location to Shastri Nagar without wiping name/issue
  const t3 = await handleConversationTurn({
    userMessage: 'अरे नहीं, सरदारपुरा नहीं शास्त्री नगर लिखो',
    language: 'hi',
    draftComplaint: t2.draftComplaint,
    userProfile: noLocProfile,
  });
  assert.equal(t3.intent, 'field_patched');
  assert.ok(/Shastri Nagar|शास्त्री नगर/i.test(t3.extraction?.location || ''));
  assert.equal(t3.extraction?.citizen_name, 'Rajesh Sharma');
  assert.equal(t3.extraction?.category, 'Water Supply');

  // Turn 4: Spoken dispatch approval
  const t4 = await handleConversationTurn({
    userMessage: 'हाँ भेज दो',
    language: 'hi',
    draftComplaint: t3.draftComplaint,
    userProfile: noLocProfile,
  });
  assert.equal(t4.shouldDispatch, true);
  assert.equal(t4.ui_action.type, 'DISPATCH_COMPLAINT');
  assert.equal(t4.stage, 'post_dispatch_offer_pdf');

  // Turn 5: Voice-triggered PDF receipt download after dispatch
  const t5 = await handleConversationTurn({
    userMessage: 'हाँ रसीद डाउनलोड कर दो',
    language: 'hi',
    draftComplaint: t4.draftComplaint,
    lastDispatchedGrievance: {
      trackingId: 'V2W-2026-9001',
      department: 'Municipal Jal Board',
      location: 'Shastri Nagar, Jodhpur',
    },
    userProfile: noLocProfile,
  });
  assert.equal(t5.ui_action.type, 'DOWNLOAD_PDF');
  assert.equal(t5.ui_action.payload?.trackingId, 'V2W-2026-9001');
});

test('Human call supports conversational GPS request & live dark theme voice command', async () => {
  const themeTurn = await handleConversationTurn({
    userMessage: 'डार्क मोड लगा दो',
    language: 'hi',
  });
  assert.equal(themeTurn.ui_action.type, 'CHANGE_THEME');
  assert.equal(themeTurn.ui_action.payload?.theme, 'dark');

  const gpsTurn = await handleConversationTurn({
    userMessage: 'मेरी अभी की लोकेशन ले लो',
    language: 'hi',
  });
  assert.equal(gpsTurn.ui_action.type, 'REQUEST_GPS');
});

test('2-way conversation starts with null category/department and never defaults non-water complaints to Water Supply', async () => {
  // Empty draft starts with nulls
  const initial = await handleConversationTurn({
    userMessage: 'नमस्ते',
    language: 'hi',
  });
  assert.equal(initial.draftComplaint.category, null);
  assert.equal(initial.draftComplaint.department, null);
  assert.equal(initial.draftComplaint.issue_description, null);

  // Turn with Electricity issue
  const elecTurn = await handleConversationTurn({
    userMessage: 'बिजली का ट्रांसफार्मर खराब है और लाइट नहीं आ रही',
    language: 'hi',
    draftComplaint: initial.draftComplaint,
  });
  assert.equal(elecTurn.draftComplaint.category, 'Electricity');
  assert.equal(elecTurn.draftComplaint.department, 'Electricity DISCOM');
  assert.equal(elecTurn.draft_updates.category, 'Electricity');
  assert.equal(elecTurn.draft_updates.department, 'Electricity DISCOM');

  // Turn with Road Pothole issue (never Water Supply)
  const roadTurn = await handleConversationTurn({
    userMessage: 'सड़क पर बहुत बड़ा गड्ढा है और गाड़ियां फंस रही हैं',
    language: 'hi',
  });
  assert.equal(roadTurn.draftComplaint.category, 'Roads & Potholes');
  assert.equal(roadTurn.draftComplaint.department, 'Public Works Department (PWD)');

  // Turn with Sanitation issue (never Water Supply)
  const sanTurn = await handleConversationTurn({
    userMessage: 'कचरा नहीं उठा है और बहुत बदबू आ रही है',
    language: 'hi',
  });
  assert.equal(sanTurn.draftComplaint.category, 'Sanitation & Waste');
  assert.equal(sanTurn.draftComplaint.department, 'Municipal Sanitation Wing');

  // Turn with Drainage issue (never Water Supply)
  const drnTurn = await handleConversationTurn({
    userMessage: 'नाली का पानी ओवरफ्लो होकर सड़क पर भर गया है',
    language: 'hi',
  });
  assert.equal(drnTurn.draftComplaint.category, 'Drainage & Sewer');
  assert.equal(drnTurn.draftComplaint.department, 'Municipal Drainage Board');

  // Turn with Streetlight issue (never Water Supply)
  const stlTurn = await handleConversationTurn({
    userMessage: 'गली का खंभा और स्ट्रीटलाइट बंद पड़ी है',
    language: 'hi',
  });
  assert.equal(stlTurn.draftComplaint.category, 'Streetlights');
  assert.equal(stlTurn.draftComplaint.department, 'Municipal Streetlight Division');

  // Mid-conversation re-classification: citizen starts with Water Supply, then switches to Electricity
  const waterStart = await handleConversationTurn({
    userMessage: 'नल में गंदा पानी आ रहा है',
    language: 'hi',
  });
  assert.equal(waterStart.draftComplaint.category, 'Water Supply');
  assert.equal(waterStart.draftComplaint.department, 'Municipal Jal Board');

  const switchedToElec = await handleConversationTurn({
    userMessage: 'नहीं, पानी छोड़िए, पहले बिजली का ट्रांसफार्मर ठीक करवाइए, वो उड़ गया है',
    language: 'hi',
    draftComplaint: waterStart.draftComplaint,
  });
  assert.equal(switchedToElec.draftComplaint.category, 'Electricity');
  assert.equal(switchedToElec.draftComplaint.department, 'Electricity DISCOM');
  assert.ok(switchedToElec.spoken_reply.includes('विद्युत वितरण') || switchedToElec.spoken_reply.includes('बिजली'));
});

test('2-way conversation immediately terminates on end-call commands without repeating tasks', async () => {
  const end1 = await handleConversationTurn({
    userMessage: 'end the call',
    language: 'en',
  });
  assert.equal(end1.ui_action.type, 'END_CALL');
  assert.equal(end1.shouldReopenMic, false);
  assert.equal(end1.draftComplaint.category, null);

  const end2 = await handleConversationTurn({
    userMessage: 'कॉल बंद करो',
    language: 'hi',
  });
  assert.equal(end2.ui_action.type, 'END_CALL');
  assert.equal(end2.shouldReopenMic, false);
});



