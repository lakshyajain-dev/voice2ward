import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanIndianCivicTranscript,
  extractGrievanceLocally,
  isNoisyOrGarbledTranscript,
  patchExtractedGrievance,
} from './localCivicNlp';

test('cleanIndianCivicTranscript strips fillers and resolves mid-sentence self-correction', () => {
  const raw =
    'Arre mera naam Rajesh Sharma hai, Sector 4... nahi nahi, Sector 5 ke Mandir wali gali mein teen din se ganda paani aa raha hai, koi sun nahi raha!';
  const { cleaned, notes } = cleanIndianCivicTranscript(raw);

  assert.equal(cleaned.includes('Sector 4'), false, 'Old corrected sector should be removed');
  assert.equal(cleaned.includes('Sector 5'), true, 'Corrected Sector 5 must be retained');
  assert.equal(/^Arre/i.test(cleaned), false, 'Leading filler "Arre" should be removed');
  assert.ok(notes.some((n) => n.includes('self-correction')));
});

test('extractGrievanceLocally extracts Dirty Water Hinglish scenario accurately', () => {
  const result = extractGrievanceLocally({
    transcript:
      'Arre mera naam Rajesh Sharma hai, Sector 4... nahi nahi, Sector 5 ke Mandir wali gali mein teen din se ganda paani aa raha hai, koi sun nahi raha, bahut pareshani hai!',
    profile: null,
  });

  assert.equal(result.citizen_name, 'Rajesh Sharma');
  assert.equal(result.category, 'Water Supply');
  assert.equal(result.department, 'Municipal Jal Board');
  assert.equal(result.location_missing, false);
  assert.ok(result.location.includes('Sector 5'));
  assert.equal(result.duration, '3 days');
  assert.equal(result.urgency, 'High');
  assert.ok(result.formal_letter_en.includes('Municipal Jal Board'));
  assert.ok(result.formal_letter_hi.includes('सेवा में'));
});

test('extractGrievanceLocally flags location_missing when skipped profile and no spoken location', () => {
  const result = extractGrievanceLocally({
    transcript:
      'Bhaiya subah se light nahi aa rahi, gali ka transformer udd gaya hai, bachche aur bujurg pareshan hain.',
    profile: {
      fullName: '',
      phone: '',
      location: null,
      profileCompleted: false,
      profileSkipped: true,
    },
  });

  assert.equal(result.category, 'Electricity');
  assert.equal(result.department, 'Electricity DISCOM');
  assert.equal(result.location_missing, true);
  assert.equal(result.duration, 'Since this morning');
  assert.equal(result.urgency, 'High');
});

test('patchExtractedGrievance updates only location without wiping citizen name or category', () => {
  const initial = extractGrievanceLocally({
    transcript: 'Mera naam Suresh hai, subah se light nahi aa rahi, transformer udd gaya hai.',
    profile: null,
  });
  assert.equal(initial.location_missing, true);

  const patched = patchExtractedGrievance(
    initial,
    'location',
    'Ward 14, Indiranagar 100ft Road',
    { lat: 12.9784, lng: 77.6408 },
  );

  assert.equal(patched.location_missing, false);
  assert.ok(patched.location.includes('Indiranagar'));
  assert.equal(patched.citizen_name, 'Suresh');
  assert.equal(patched.category, 'Electricity');
  assert.deepEqual(patched.gps_coordinates, { lat: 12.9784, lng: 77.6408 });
});

test('isNoisyOrGarbledTranscript catches short filler/noise transcripts', () => {
  assert.equal(isNoisyOrGarbledTranscript('uhh hmm'), true);
  assert.equal(isNoisyOrGarbledTranscript('arre bhaiya'), true);
  assert.equal(isNoisyOrGarbledTranscript('Ward 12 mein kachra jama hai'), false);
});

test('classifyCivicCategory accurately classifies each category in Devanagari and Hinglish without defaulting to Water Supply', () => {
  // Electricity (Electricity DISCOM)
  const el1 = extractGrievanceLocally({ transcript: 'हमारी गली में बिजली चली गई है और वोल्टेज कम है', profile: null });
  assert.equal(el1.category, 'Electricity');
  assert.equal(el1.department, 'Electricity DISCOM');

  const el2 = extractGrievanceLocally({ transcript: 'Subah se power cut hai aur transformer se sparks nikal rahe hain', profile: null });
  assert.equal(el2.category, 'Electricity');
  assert.equal(el2.department, 'Electricity DISCOM');

  // Sanitation (Municipal Sanitation Wing)
  const san1 = extractGrievanceLocally({ transcript: 'गली में बहुत कचरा और गंदगी फैली हुई है, सफाई नहीं हो रही', profile: null });
  assert.equal(san1.category, 'Sanitation & Waste');
  assert.equal(san1.department, 'Municipal Sanitation Wing');

  const san2 = extractGrievanceLocally({ transcript: '4 din se kooda aur garbage dustbin se bahar phaila hai', profile: null });
  assert.equal(san2.category, 'Sanitation & Waste');
  assert.equal(san2.department, 'Municipal Sanitation Wing');

  // Streetlights (Municipal Streetlight Division)
  const sl1 = extractGrievanceLocally({ transcript: 'सड़क का खंभा और स्ट्रीटलाइट बंद है, अंधेरा रहता है', profile: null });
  assert.equal(sl1.category, 'Streetlights');
  assert.equal(sl1.department, 'Municipal Streetlight Division');

  const sl2 = extractGrievanceLocally({ transcript: 'Pole lamp and streetlight bulb not working on main road', profile: null });
  assert.equal(sl2.category, 'Streetlights');
  assert.equal(sl2.department, 'Municipal Streetlight Division');

  // Roads (Public Works Department (PWD))
  const rd1 = extractGrievanceLocally({ transcript: 'मुख्य सड़क पर बहुत गहरे गड्ढे हो गए हैं, आवागमन बंद है', profile: null });
  assert.equal(rd1.category, 'Roads & Potholes');
  assert.equal(rd1.department, 'Public Works Department (PWD)');

  const rd2 = extractGrievanceLocally({ transcript: 'Broken road and severe pothole causing traffic jam', profile: null });
  assert.equal(rd2.category, 'Roads & Potholes');
  assert.equal(rd2.department, 'Public Works Department (PWD)');

  // Drainage (Municipal Drainage Board)
  const dr1 = extractGrievanceLocally({ transcript: 'नाली और सीवर का गटर चोक हो गया है, जलभराव हो गया है', profile: null });
  assert.equal(dr1.category, 'Drainage & Sewer');
  assert.equal(dr1.department, 'Municipal Drainage Board');

  const dr2 = extractGrievanceLocally({ transcript: 'Sewer line and open drain choked, waterlogging on street', profile: null });
  assert.equal(dr2.category, 'Drainage & Sewer');
  assert.equal(dr2.department, 'Municipal Drainage Board');

  // Water (Municipal Jal Board) - ONLY when water words appear
  const wt1 = extractGrievanceLocally({ transcript: 'नल में गंदा पानी आ रहा है और पाइपलाइन लीकेज है', profile: null });
  assert.equal(wt1.category, 'Water Supply');
  assert.equal(wt1.department, 'Municipal Jal Board');

  // General Civic Issue (Municipal Public Grievance Cell) - never Water Supply
  const gen1 = extractGrievanceLocally({ transcript: 'पार्क में आवारा कुत्तों का आतंक है और झूले टूटे हैं', profile: null });
  assert.equal(gen1.category, 'General Civic Issue');
  assert.equal(gen1.department, 'Municipal Public Grievance Cell');

  // With categoryHint: 'Water Supply', unclassified text still never defaults to Water Supply without water keywords
  const gen2 = extractGrievanceLocally({ transcript: 'Loudspeaker playing loudly at midnight', categoryHint: 'Water Supply', profile: null });
  assert.equal(gen2.category, 'General Civic Issue');
  assert.equal(gen2.department, 'Municipal Public Grievance Cell');
});

