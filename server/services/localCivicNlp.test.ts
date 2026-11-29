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
