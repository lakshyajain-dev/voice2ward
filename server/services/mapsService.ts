import type { CitizenLocation } from '../types';

export interface PlaceSearchResult {
  id: string;
  title: string;
  subtitle: string;
  formattedAddress: string;
  locality: string;
  ward: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lon: number;
  source: 'google-maps' | 'nominatim' | 'photon' | 'indian-index';
}

/**
 * Rich built-in Indian Cities & Landmarks index (40+ cities & wards including Jodhpur)
 * ensuring instant place search even if external geocoding APIs are slow or offline.
 */
export const INDIAN_PLACES_INDEX: PlaceSearchResult[] = [
  // Jodhpur & Major Jodhpur Localities
  { id: 'in-jodhpur', title: 'Jodhpur, Rajasthan', subtitle: 'Sun City · Municipal Corporation Jodhpur', formattedAddress: 'Jodhpur, Rajasthan 342001, India', locality: 'Jodhpur City', ward: 'Ward 14 — Jodhpur', city: 'Jodhpur', state: 'Rajasthan', pincode: '342001', lat: 26.2389, lon: 73.0243, source: 'indian-index' },
  { id: 'in-jodhpur-sardarpura', title: 'Sardarpura, Jodhpur', subtitle: 'Commercial & Residential Hub · Jodhpur, Rajasthan', formattedAddress: 'Sardarpura B Road, Jodhpur, Rajasthan 342003', locality: 'Sardarpura', ward: 'Ward 28 — Sardarpura', city: 'Jodhpur', state: 'Rajasthan', pincode: '342003', lat: 26.2775, lon: 73.0085, source: 'indian-index' },
  { id: 'in-jodhpur-shastri', title: 'Shastri Nagar, Jodhpur', subtitle: 'Sector A–H · Jodhpur, Rajasthan', formattedAddress: 'Shastri Nagar, Jodhpur, Rajasthan 342003', locality: 'Shastri Nagar', ward: 'Ward 22 — Shastri Nagar', city: 'Jodhpur', state: 'Rajasthan', pincode: '342003', lat: 26.2654, lon: 72.9963, source: 'indian-index' },
  { id: 'in-jodhpur-paota', title: 'Paota, Jodhpur', subtitle: 'Paota Circle & Mandore Road · Jodhpur, Rajasthan', formattedAddress: 'Paota C Road, Near Paota Circle, Jodhpur, Rajasthan 342006', locality: 'Paota', ward: 'Ward 42 — Paota', city: 'Jodhpur', state: 'Rajasthan', pincode: '342006', lat: 26.2981, lon: 73.0389, source: 'indian-index' },
  { id: 'in-jodhpur-ratanada', title: 'Ratanada, Jodhpur', subtitle: 'Subhash Chowk & Residency Road · Jodhpur, Rajasthan', formattedAddress: 'Ratanada, Residency Road, Jodhpur, Rajasthan 342011', locality: 'Ratanada', ward: 'Ward 35 — Ratanada', city: 'Jodhpur', state: 'Rajasthan', pincode: '342011', lat: 26.2724, lon: 73.0332, source: 'indian-index' },
  { id: 'in-jodhpur-clocktower', title: 'Clock Tower (Ghanta Ghar), Jodhpur', subtitle: 'Sardar Market · Old City, Jodhpur, Rajasthan', formattedAddress: 'Ghanta Ghar, Sardar Market, Jodhpur, Rajasthan 342001', locality: 'Clock Tower', ward: 'Ward 10 — Old City', city: 'Jodhpur', state: 'Rajasthan', pincode: '342001', lat: 26.2952, lon: 73.0243, source: 'indian-index' },

  // Rajasthan
  { id: 'in-jaipur', title: 'Jaipur, Rajasthan', subtitle: 'Malviya Nagar & Pink City · Rajasthan', formattedAddress: 'Malviya Nagar, Jaipur, Rajasthan 302017', locality: 'Malviya Nagar', ward: 'Ward 52 — Malviya Nagar', city: 'Jaipur', state: 'Rajasthan', pincode: '302017', lat: 26.8549, lon: 75.8243, source: 'indian-index' },
  { id: 'in-udaipur', title: 'Udaipur, Rajasthan', subtitle: 'Hiran Magri & Fateh Sagar · Rajasthan', formattedAddress: 'Hiran Magri Sector 4, Udaipur, Rajasthan 313002', locality: 'Hiran Magri', ward: 'Ward 18 — Udaipur', city: 'Udaipur', state: 'Rajasthan', pincode: '313002', lat: 24.5854, lon: 73.7125, source: 'indian-index' },
  { id: 'in-kota', title: 'Kota, Rajasthan', subtitle: 'Talwandi & Vigyan Nagar · Rajasthan', formattedAddress: 'Talwandi, Kota, Rajasthan 324005', locality: 'Talwandi', ward: 'Ward 24 — Kota', city: 'Kota', state: 'Rajasthan', pincode: '324005', lat: 25.1463, lon: 75.8456, source: 'indian-index' },
  { id: 'in-ajmer', title: 'Ajmer, Rajasthan', subtitle: 'Vaishali Nagar · Ajmer, Rajasthan', formattedAddress: 'Vaishali Nagar, Ajmer, Rajasthan 305001', locality: 'Vaishali Nagar', ward: 'Ward 19 — Ajmer', city: 'Ajmer', state: 'Rajasthan', pincode: '305001', lat: 26.4733, lon: 74.6309, source: 'indian-index' },
  { id: 'in-bikaner', title: 'Bikaner, Rajasthan', subtitle: 'JNV Colony · Bikaner, Rajasthan', formattedAddress: 'JNV Colony, Bikaner, Rajasthan 334003', locality: 'JNV Colony', ward: 'Ward 15 — Bikaner', city: 'Bikaner', state: 'Rajasthan', pincode: '334003', lat: 28.0229, lon: 73.3119, source: 'indian-index' },

  // Delhi NCR
  { id: 'in-delhi-lajpat', title: 'Lajpat Nagar II, New Delhi', subtitle: 'Central Market Road · South Delhi', formattedAddress: 'Central Market Road, Lajpat Nagar II, New Delhi 110024', locality: 'Lajpat Nagar II', ward: 'Ward 144 — Lajpat Nagar', city: 'New Delhi', state: 'Delhi', pincode: '110024', lat: 28.5677, lon: 77.2433, source: 'indian-index' },
  { id: 'in-delhi-dwarka', title: 'Dwarka Sector 12, New Delhi', subtitle: 'West Delhi · MCD Dwarka Zone', formattedAddress: 'Sector 12, Dwarka, New Delhi 110078', locality: 'Dwarka Sector 12', ward: 'Ward 135 — Dwarka', city: 'New Delhi', state: 'Delhi', pincode: '110078', lat: 28.5921, lon: 77.0460, source: 'indian-index' },
  { id: 'in-delhi-rohini', title: 'Rohini Sector 5, New Delhi', subtitle: 'North West Delhi · MCD Rohini Zone', formattedAddress: 'Sector 5, Rohini, New Delhi 110085', locality: 'Rohini Sector 5', ward: 'Ward 24 — Rohini', city: 'New Delhi', state: 'Delhi', pincode: '110085', lat: 28.7126, lon: 77.1128, source: 'indian-index' },
  { id: 'in-noida', title: 'Noida Sector 62, Uttar Pradesh', subtitle: 'Gautam Buddha Nagar · Delhi NCR', formattedAddress: 'Sector 62, Noida, Uttar Pradesh 201309', locality: 'Sector 62', ward: 'Ward 11 — Noida', city: 'Noida', state: 'Uttar Pradesh', pincode: '201309', lat: 28.6279, lon: 77.3649, source: 'indian-index' },
  { id: 'in-gurugram', title: 'Gurugram Sector 56, Haryana', subtitle: 'Golf Course Extension · Gurugram', formattedAddress: 'Sector 56, Gurugram, Haryana 122011', locality: 'Sector 56', ward: 'Ward 31 — Gurugram', city: 'Gurugram', state: 'Haryana', pincode: '122011', lat: 28.4253, lon: 77.0998, source: 'indian-index' },

  // Karnataka
  { id: 'in-bengaluru-indiranagar', title: 'Indiranagar Sector 5, Bengaluru', subtitle: '100 Feet Road & Mandir Wali Gali · Karnataka', formattedAddress: 'Sector 5, Near Hanuman Mandir, Indiranagar, Bengaluru 560038', locality: 'Indiranagar', ward: 'Ward 12 — Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038', lat: 12.9784, lon: 77.6408, source: 'indian-index' },
  { id: 'in-bengaluru-koramangala', title: 'Koramangala 4th Block, Bengaluru', subtitle: 'South Bengaluru · BBMP Ward 151', formattedAddress: '4th Block, Koramangala, Bengaluru, Karnataka 560034', locality: 'Koramangala', ward: 'Ward 151 — Koramangala', city: 'Bengaluru', state: 'Karnataka', pincode: '560034', lat: 12.9352, lon: 77.6245, source: 'indian-index' },
  { id: 'in-bengaluru-whitefield', title: 'Whitefield, Bengaluru', subtitle: 'ITPL Main Road · East Bengaluru', formattedAddress: 'Whitefield Main Road, Bengaluru, Karnataka 560066', locality: 'Whitefield', ward: 'Ward 84 — Whitefield', city: 'Bengaluru', state: 'Karnataka', pincode: '560066', lat: 12.9698, lon: 77.7500, source: 'indian-index' },
  { id: 'in-tumakuru', title: 'Tumakuru, Karnataka', subtitle: 'BH Road & SIT Layout · Karnataka', formattedAddress: 'SIT Extension, Tumakuru, Karnataka 572103', locality: 'SIT Extension', ward: 'Ward 19 — Tumakuru', city: 'Tumakuru', state: 'Karnataka', pincode: '572103', lat: 13.3379, lon: 77.1173, source: 'indian-index' },
  { id: 'in-mysuru', title: 'Mysuru, Karnataka', subtitle: 'Vijayanagar & Gokulam · Karnataka', formattedAddress: 'Vijayanagar 2nd Stage, Mysuru, Karnataka 570017', locality: 'Vijayanagar', ward: 'Ward 26 — Mysuru', city: 'Mysuru', state: 'Karnataka', pincode: '570017', lat: 12.2958, lon: 76.6394, source: 'indian-index' },

  // Maharashtra
  { id: 'in-mumbai-andheri', title: 'Andheri West, Mumbai', subtitle: 'JP Road & Azad Nagar · BMC K-West Ward', formattedAddress: 'JP Road, Andheri West, Mumbai, Maharashtra 400058', locality: 'Andheri West', ward: 'K-West Ward', city: 'Mumbai', state: 'Maharashtra', pincode: '400058', lat: 19.1285, lon: 72.8364, source: 'indian-index' },
  { id: 'in-mumbai-bandra', title: 'Bandra West, Mumbai', subtitle: 'Hill Road & Pali Hill · BMC H-West Ward', formattedAddress: 'Hill Road, Bandra West, Mumbai, Maharashtra 400050', locality: 'Bandra West', ward: 'H-West Ward', city: 'Mumbai', state: 'Maharashtra', pincode: '400050', lat: 19.0596, lon: 72.8295, source: 'indian-index' },
  { id: 'in-pune-kothrud', title: 'Kothrud, Pune', subtitle: 'Paud Road & Karve Statue · PMC Ward 31', formattedAddress: 'Paud Road, Kothrud, Pune, Maharashtra 411038', locality: 'Kothrud', ward: 'Ward 31 — Kothrud', city: 'Pune', state: 'Maharashtra', pincode: '411038', lat: 18.5074, lon: 73.8077, source: 'indian-index' },
  { id: 'in-pune-baner', title: 'Baner, Pune', subtitle: 'Baner High Street · PMC Ward 9', formattedAddress: 'Baner Road, Pune, Maharashtra 411045', locality: 'Baner', ward: 'Ward 9 — Baner', city: 'Pune', state: 'Maharashtra', pincode: '411045', lat: 18.5590, lon: 73.7868, source: 'indian-index' },
  { id: 'in-nagpur', title: 'Nagpur, Maharashtra', subtitle: 'Dharampeth & Sitabuldi · NMC', formattedAddress: 'Dharampeth, Nagpur, Maharashtra 440010', locality: 'Dharampeth', ward: 'Ward 15 — Dharampeth', city: 'Nagpur', state: 'Maharashtra', pincode: '440010', lat: 21.1458, lon: 79.0882, source: 'indian-index' },

  // Telangana, Tamil Nadu, Kerala, Andhra
  { id: 'in-hyderabad', title: 'Hyderabad, Telangana', subtitle: 'Banjara Hills & Jubilee Hills · GHMC', formattedAddress: 'Road No. 12, Banjara Hills, Hyderabad, Telangana 500034', locality: 'Banjara Hills', ward: 'Ward 93 — Banjara Hills', city: 'Hyderabad', state: 'Telangana', pincode: '500034', lat: 17.4126, lon: 78.4483, source: 'indian-index' },
  { id: 'in-chennai', title: 'Chennai, Tamil Nadu', subtitle: 'Adyar & Anna Nagar · GCC Zone 13', formattedAddress: 'LB Road, Adyar, Chennai, Tamil Nadu 600020', locality: 'Adyar', ward: 'Ward 176 — Adyar', city: 'Chennai', state: 'Tamil Nadu', pincode: '600020', lat: 13.0067, lon: 80.2572, source: 'indian-index' },
  { id: 'in-coimbatore', title: 'Coimbatore, Tamil Nadu', subtitle: 'RS Puram · CCMC', formattedAddress: 'DB Road, RS Puram, Coimbatore, Tamil Nadu 641002', locality: 'RS Puram', ward: 'Ward 71 — RS Puram', city: 'Coimbatore', state: 'Tamil Nadu', pincode: '641002', lat: 11.0081, lon: 76.9510, source: 'indian-index' },
  { id: 'in-kochi', title: 'Kochi, Kerala', subtitle: 'Edappally & MG Road · Ernakulam', formattedAddress: 'MG Road, Ernakulam, Kochi, Kerala 682016', locality: 'Ernakulam', ward: 'Ward 62 — Kochi', city: 'Kochi', state: 'Kerala', pincode: '682016', lat: 9.9675, lon: 76.2869, source: 'indian-index' },
  { id: 'in-visakhapatnam', title: 'Visakhapatnam, Andhra Pradesh', subtitle: 'MVP Colony · GVMC', formattedAddress: 'MVP Colony, Visakhapatnam, Andhra Pradesh 530017', locality: 'MVP Colony', ward: 'Ward 21 — MVP Colony', city: 'Visakhapatnam', state: 'Andhra Pradesh', pincode: '530017', lat: 17.7447, lon: 83.3311, source: 'indian-index' },

  // West Bengal, Gujarat, UP, MP, Bihar, Punjab, Assam
  { id: 'in-kolkata', title: 'Kolkata, West Bengal', subtitle: 'Salt Lake Sector V & Bidhannagar', formattedAddress: 'Salt Lake Sector II, Kolkata, West Bengal 700091', locality: 'Salt Lake', ward: 'Ward 31 — Bidhannagar', city: 'Kolkata', state: 'West Bengal', pincode: '700091', lat: 22.5867, lon: 88.4173, source: 'indian-index' },
  { id: 'in-ahmedabad', title: 'Ahmedabad, Gujarat', subtitle: 'Navrangpura & SG Highway · AMC', formattedAddress: 'CG Road, Navrangpura, Ahmedabad, Gujarat 380009', locality: 'Navrangpura', ward: 'Ward 16 — Navrangpura', city: 'Ahmedabad', state: 'Gujarat', pincode: '380009', lat: 23.0365, lon: 72.5611, source: 'indian-index' },
  { id: 'in-surat', title: 'Surat, Gujarat', subtitle: 'Adajan & Vesu · SMC', formattedAddress: 'Adajan Patia, Surat, Gujarat 395009', locality: 'Adajan', ward: 'Ward 12 — Adajan', city: 'Surat', state: 'Gujarat', pincode: '395009', lat: 21.1959, lon: 72.7933, source: 'indian-index' },
  { id: 'in-vadodara', title: 'Vadodara, Gujarat', subtitle: 'Alkapuri · VMC', formattedAddress: 'RC Dutt Road, Alkapuri, Vadodara, Gujarat 390007', locality: 'Alkapuri', ward: 'Ward 8 — Alkapuri', city: 'Vadodara', state: 'Gujarat', pincode: '390007', lat: 22.3106, lon: 73.1726, source: 'indian-index' },
  { id: 'in-lucknow', title: 'Lucknow, Uttar Pradesh', subtitle: 'Gomti Nagar & Hazratganj · LMC', formattedAddress: 'Vibhuti Khand, Gomti Nagar, Lucknow, Uttar Pradesh 226010', locality: 'Gomti Nagar', ward: 'Ward 56 — Gomti Nagar', city: 'Lucknow', state: 'Uttar Pradesh', pincode: '226010', lat: 26.8548, lon: 81.0052, source: 'indian-index' },
  { id: 'in-varanasi', title: 'Varanasi, Uttar Pradesh', subtitle: 'Lanka & Sigra · VNN', formattedAddress: 'Sigra Crossing, Varanasi, Uttar Pradesh 221010', locality: 'Sigra', ward: 'Ward 40 — Sigra', city: 'Varanasi', state: 'Uttar Pradesh', pincode: '221010', lat: 25.3176, lon: 82.9739, source: 'indian-index' },
  { id: 'in-agra', title: 'Agra, Uttar Pradesh', subtitle: 'Sanjay Place & Tajganj · AMC', formattedAddress: 'Sanjay Place, Civil Lines, Agra, Uttar Pradesh 282002', locality: 'Civil Lines', ward: 'Ward 29 — Agra', city: 'Agra', state: 'Uttar Pradesh', pincode: '282002', lat: 27.1983, lon: 78.0060, source: 'indian-index' },
  { id: 'in-indore', title: 'Indore, Madhya Pradesh', subtitle: 'Vijay Nagar & Palasia · IMC', formattedAddress: 'Vijay Nagar Square, Indore, Madhya Pradesh 452010', locality: 'Vijay Nagar', ward: 'Ward 36 — Vijay Nagar', city: 'Indore', state: 'Madhya Pradesh', pincode: '452010', lat: 22.7533, lon: 75.8937, source: 'indian-index' },
  { id: 'in-bhopal', title: 'Bhopal, Madhya Pradesh', subtitle: 'Arera Colony & MP Nagar · BMC', formattedAddress: 'Arera Colony, Bhopal, Madhya Pradesh 462016', locality: 'Arera Colony', ward: 'Ward 45 — Arera Colony', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462016', lat: 23.2167, lon: 77.4344, source: 'indian-index' },
  { id: 'in-patna', title: 'Patna, Bihar', subtitle: 'Boring Road & Kankarbagh · PMC', formattedAddress: 'Boring Road Crossing, Patna, Bihar 800001', locality: 'Boring Road', ward: 'Ward 23 — Patna', city: 'Patna', state: 'Bihar', pincode: '800001', lat: 25.6154, lon: 85.1157, source: 'indian-index' },
  { id: 'in-chandigarh', title: 'Chandigarh Sector 17', subtitle: 'Sector 17 Plaza · MCC', formattedAddress: 'Sector 17, Chandigarh 160017', locality: 'Sector 17', ward: 'Ward 17 — Chandigarh', city: 'Chandigarh', state: 'Chandigarh', pincode: '160017', lat: 30.7415, lon: 76.7821, source: 'indian-index' },
  { id: 'in-guwahati', title: 'Guwahati, Assam', subtitle: 'GS Road & Dispur · GMC', formattedAddress: 'GS Road, Dispur, Guwahati, Assam 781006', locality: 'Dispur', ward: 'Ward 33 — Dispur', city: 'Guwahati', state: 'Assam', pincode: '781006', lat: 26.1445, lon: 91.7362, source: 'indian-index' },
  { id: 'in-bhubaneswar', title: 'Bhubaneswar, Odisha', subtitle: 'Saheed Nagar & Patia · BMC', formattedAddress: 'Saheed Nagar, Bhubaneswar, Odisha 751007', locality: 'Saheed Nagar', ward: 'Ward 30 — Saheed Nagar', city: 'Bhubaneswar', state: 'Odisha', pincode: '751007', lat: 20.2906, lon: 85.8436, source: 'indian-index' },
  { id: 'in-dehradun', title: 'Dehradun, Uttarakhand', subtitle: 'Rajpur Road · Dehradun Municipal Corp', formattedAddress: 'Rajpur Road, Dehradun, Uttarakhand 248001', locality: 'Rajpur Road', ward: 'Ward 14 — Dehradun', city: 'Dehradun', state: 'Uttarakhand', pincode: '248001', lat: 30.3455, lon: 78.0558, source: 'indian-index' },
];

export function isGoogleMapsConfigured(): boolean {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  return Boolean(key && key !== 'your_google_maps_api_key_here');
}

export function searchLocalIndianPlaces(query: string): PlaceSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return INDIAN_PLACES_INDEX.slice(0, 6);

  const tokens = q.split(/\s+/).filter(Boolean);
  return INDIAN_PLACES_INDEX.filter((place) => {
    const haystack = `${place.title} ${place.subtitle} ${place.locality} ${place.city} ${place.state} ${place.pincode} ${place.ward}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  }).slice(0, 6);
}

export function findNearestIndianPlace(lat: number, lon: number): PlaceSearchResult {
  let closest = INDIAN_PLACES_INDEX[0];
  let minDistSq = Infinity;
  for (const p of INDIAN_PLACES_INDEX) {
    const dLat = p.lat - lat;
    const dLon = p.lon - lon;
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < minDistSq) {
      minDistSq = distSq;
      closest = p;
    }
  }
  return closest;
}

export async function searchPlaces(
  query: string,
): Promise<{ provider: string; notice: string; results: PlaceSearchResult[] }> {
  const cleanQuery = query.trim().slice(0, 120);
  const localMatches = searchLocalIndianPlaces(cleanQuery);

  if (!cleanQuery) {
    return {
      provider: isGoogleMapsConfigured() ? 'google-maps' : 'openstreetmap',
      notice: isGoogleMapsConfigured()
        ? 'Google Maps Places Active'
        : 'Google Maps key not set — using OpenStreetMap',
      results: localMatches,
    };
  }

  // 1. Google Geocoding / Places when GOOGLE_MAPS_API_KEY is configured
  if (isGoogleMapsConfigured()) {
    try {
      const gmUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      gmUrl.searchParams.set('address', `${cleanQuery}, India`);
      gmUrl.searchParams.set('region', 'in');
      gmUrl.searchParams.set('key', process.env.GOOGLE_MAPS_API_KEY!.trim());

      const res = await fetch(gmUrl.toString(), { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{
            place_id?: string;
            formatted_address?: string;
            geometry?: { location?: { lat: number; lng: number } };
            address_components?: Array<{ long_name: string; types: string[] }>;
          }>;
        };
        const mapped: PlaceSearchResult[] = (data.results || [])
          .filter((r) => r.geometry?.location)
          .slice(0, 6)
          .map((r, idx) => {
            const comp = (t: string) =>
              r.address_components?.find((c) => c.types.includes(t))?.long_name || '';
            const locality = comp('sublocality_level_1') || comp('locality') || cleanQuery;
            const city = comp('locality') || comp('administrative_area_level_2') || locality;
            const state = comp('administrative_area_level_1') || 'India';
            return {
              id: r.place_id || `gm-${idx}`,
              title: locality === city ? `${city}, ${state}` : `${locality}, ${city}`,
              subtitle: r.formatted_address || `${city}, ${state}`,
              formattedAddress: r.formatted_address || `${locality}, ${city}`,
              locality,
              ward: comp('sublocality_level_2') || `Ward — ${locality}`,
              city,
              state,
              pincode: comp('postal_code') || '',
              lat: r.geometry!.location!.lat,
              lon: r.geometry!.location!.lng,
              source: 'google-maps',
            };
          });
        if (mapped.length > 0) {
          return {
            provider: 'google-maps',
            notice: 'Powered by Google Maps Geocoding',
            results: mapped,
          };
        }
      }
    } catch {
      // Fall through to Nominatim / Photon / Local index
    }
  }

  // 2. OpenStreetMap Nominatim (India-scoped) with polite User-Agent
  const externalResults: PlaceSearchResult[] = [];
  try {
    const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
    nomUrl.searchParams.set('q', cleanQuery);
    nomUrl.searchParams.set('format', 'json');
    nomUrl.searchParams.set('addressdetails', '1');
    nomUrl.searchParams.set('countrycodes', 'in');
    nomUrl.searchParams.set('limit', '6');

    const nomRes = await fetch(nomUrl.toString(), {
      headers: {
        'User-Agent': 'Voice2Ward-CivicApp/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(3800),
    });

    if (nomRes.ok) {
      const items = (await nomRes.json()) as Array<{
        place_id?: number;
        display_name?: string;
        lat?: string;
        lon?: string;
        name?: string;
        address?: Record<string, string>;
      }>;
      for (const item of items) {
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const addr = item.address || {};
        const locality =
          item.name || addr.suburb || addr.neighbourhood || addr.city || addr.town || cleanQuery;
        const city = addr.city || addr.town || addr.state_district || addr.county || locality;
        const state = addr.state || 'India';
        const ward = addr.city_district || addr.quarter || `Ward — ${locality}`;
        externalResults.push({
          id: `nom-${item.place_id ?? `${lat}-${lon}`}`,
          title: locality.toLowerCase() === city.toLowerCase() ? `${city}, ${state}` : `${locality}, ${city}`,
          subtitle: item.display_name || `${locality}, ${city}, ${state}`,
          formattedAddress: item.display_name || `${locality}, ${city}, ${state}`,
          locality,
          ward,
          city,
          state,
          pincode: addr.postcode || '',
          lat,
          lon,
          source: 'nominatim',
        });
      }
    }
  } catch {
    // Try Photon fallback below
  }

  // 3. Photon (Komoot OpenStreetMap search) if Nominatim returned empty
  if (externalResults.length === 0) {
    try {
      const photonUrl = new URL('https://photon.komoot.io/api/');
      photonUrl.searchParams.set('q', `${cleanQuery}, India`);
      photonUrl.searchParams.set('limit', '6');

      const pRes = await fetch(photonUrl.toString(), {
        headers: { 'User-Agent': 'Voice2Ward-CivicApp/1.0' },
        signal: AbortSignal.timeout(3200),
      });
      if (pRes.ok) {
        const pData = (await pRes.json()) as {
          features?: Array<{
            geometry?: { coordinates?: [number, number] };
            properties?: {
              osm_id?: number;
              name?: string;
              city?: string;
              district?: string;
              state?: string;
              postcode?: string;
            };
          }>;
        };
        for (const f of pData.features || []) {
          const coords = f.geometry?.coordinates;
          const props = f.properties || {};
          if (!coords || coords.length < 2) continue;
          const [lon, lat] = coords;
          const locality = props.name || props.district || props.city || cleanQuery;
          const city = props.city || props.district || locality;
          const state = props.state || 'India';
          externalResults.push({
            id: `photon-${props.osm_id ?? `${lat}-${lon}`}`,
            title: locality === city ? `${city}, ${state}` : `${locality}, ${city}`,
            subtitle: [locality, city, state, props.postcode].filter(Boolean).join(', '),
            formattedAddress: [locality, city, state, props.postcode].filter(Boolean).join(', '),
            locality,
            ward: props.district || `Ward — ${locality}`,
            city,
            state,
            pincode: props.postcode || '',
            lat,
            lon,
            source: 'photon',
          });
        }
      }
    } catch {
      // Fall back smoothly to localMatches
    }
  }

  // Merge local Indian index hits first when exact city/locality matches exist (e.g., Jodhpur)
  const merged: PlaceSearchResult[] = [];
  const seenKeys = new Set<string>();
  const addUnique = (p: PlaceSearchResult) => {
    const key = `${p.title.toLowerCase()}-${p.lat.toFixed(2)}-${p.lon.toFixed(2)}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      merged.push(p);
    }
  };

  for (const l of localMatches) addUnique(l);
  for (const ext of externalResults) addUnique(ext);

  return {
    provider: 'openstreetmap',
    notice: 'Google Maps key not set — using OpenStreetMap',
    results: merged.slice(0, 6),
  };
}

export async function reverseGeocodeCoords(
  lat: number,
  lon: number,
): Promise<{ provider: string; notice: string; location: CitizenLocation }> {
  // 1. Google Maps Geocoding API if configured
  if (isGoogleMapsConfigured()) {
    try {
      const gmUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      gmUrl.searchParams.set('latlng', `${lat},${lon}`);
      gmUrl.searchParams.set('key', process.env.GOOGLE_MAPS_API_KEY!.trim());
      const gmRes = await fetch(gmUrl.toString(), { signal: AbortSignal.timeout(4000) });
      if (gmRes.ok) {
        const gmData = (await gmRes.json()) as {
          results?: Array<{
            formatted_address?: string;
            address_components?: Array<{ long_name: string; types: string[] }>;
          }>;
        };
        const first = gmData.results?.[0];
        if (first?.formatted_address) {
          const findComp = (type: string) =>
            first.address_components?.find((c) => c.types.includes(type))?.long_name || '';
          const locality = findComp('sublocality_level_1') || findComp('neighborhood') || 'Local Sector';
          const city = findComp('locality') || findComp('administrative_area_level_2') || 'India';
          const state = findComp('administrative_area_level_1') || '';
          return {
            provider: 'google-maps',
            notice: 'Geocoded via Google Maps API',
            location: {
              formattedAddress: first.formatted_address,
              locality,
              ward: findComp('sublocality_level_2') || `Ward — ${locality}`,
              city,
              state,
              pincode: findComp('postal_code') || '',
              coordinates: { lat, lng: lon },
              source: 'gps',
            },
          };
        }
      }
    } catch {
      // Fall through to OpenStreetMap Nominatim
    }
  }

  // 2. OpenStreetMap Nominatim reverse geocoding
  try {
    const osmUrl = new URL('https://nominatim.openstreetmap.org/reverse');
    osmUrl.searchParams.set('format', 'jsonv2');
    osmUrl.searchParams.set('lat', String(lat));
    osmUrl.searchParams.set('lon', String(lon));
    osmUrl.searchParams.set('zoom', '18');
    osmUrl.searchParams.set('addressdetails', '1');

    const osmRes = await fetch(osmUrl.toString(), {
      headers: {
        'User-Agent': 'Voice2Ward-CivicApp/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4200),
    });

    if (osmRes.ok) {
      const data = (await osmRes.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address || {};
      const locality =
        addr.suburb || addr.neighbourhood || addr.road || addr.residential || addr.town || 'Local Sector';
      const city = addr.city || addr.town || addr.state_district || addr.county || 'India';
      const state = addr.state || '';
      const pincode = addr.postcode || '';
      const ward = addr.city_district || addr.quarter || `Ward — ${locality}`;

      const formattedParts = [locality, city, state, pincode].filter(Boolean);
      return {
        provider: 'openstreetmap',
        notice: 'Google Maps key not set — using OpenStreetMap',
        location: {
          formattedAddress:
            data.display_name || formattedParts.join(', '),
          locality,
          ward,
          city,
          state,
          pincode,
          coordinates: { lat, lng: lon },
          source: 'gps',
        },
      };
    }
  } catch {
    // Graceful nearest Indian locality fallback
  }

  const nearest = findNearestIndianPlace(lat, lon);
  return {
    provider: 'openstreetmap',
    notice: 'Google Maps key not set — using OpenStreetMap',
    location: {
      formattedAddress: `${nearest.locality}, ${nearest.city}, ${nearest.state} ${nearest.pincode} (${lat.toFixed(4)}° N, ${lon.toFixed(4)}° E)`,
      locality: nearest.locality,
      ward: nearest.ward,
      city: nearest.city,
      state: nearest.state,
      pincode: nearest.pincode,
      coordinates: { lat, lng: lon },
      source: 'map',
    },
  };
}
