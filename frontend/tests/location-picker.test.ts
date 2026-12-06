jest.mock('leaflet', () => ({
  __esModule: true,
  default: {
    map: jest.fn(),
    tileLayer: jest.fn(),
    marker: jest.fn(),
    divIcon: jest.fn(),
  },
}));

import {
  forwardGeocodeAddress,
  reverseGeocodeCoords,
  LocationMapPicker,
} from '../src/components/LocationMapPicker';

describe('OpenStreetMap LocationMapPicker & Geocoding Tests', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('should export LocationMapPicker component', () => {
    expect(typeof LocationMapPicker).toBe('function');
  });

  it('should forward-geocode a typed address via Nominatim cleanly', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          display_name: 'Town Hall, Mysuru, Karnataka, India',
          lat: '12.3052',
          lon: '76.6552',
          address: { city: 'Mysuru', state: 'Karnataka' },
        },
      ],
    } as any);

    const res = await forwardGeocodeAddress('Town Hall Mysuru');
    expect(res).toEqual({
      address: 'Town Hall, Mysuru, Karnataka, India',
      city: 'Mysuru',
      latitude: 12.3052,
      longitude: 76.6552,
    });
  });

  it('should reverse-geocode map pin coordinates via Nominatim cleanly', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        display_name: 'Bannerghatta Road, Bengaluru, Karnataka',
        address: { city: 'Bengaluru', state: 'Karnataka' },
      }),
    } as any);

    const res = await reverseGeocodeCoords(12.8962, 77.5991);
    expect(res).toEqual({
      address: 'Bannerghatta Road, Bengaluru, Karnataka',
      city: 'Bengaluru',
    });
  });

  it('should fallback gracefully when geocoding service is unreachable', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Network offline'));

    const fwd = await forwardGeocodeAddress('Unknown Venue');
    expect(fwd).toBeNull();

    const rev = await reverseGeocodeCoords(12.3519, 76.6115);
    expect(rev.address).toContain('12.3519');
    expect(rev.address).toContain('76.6115');
    expect(rev.city).toBe('Bengaluru');
  });
});
