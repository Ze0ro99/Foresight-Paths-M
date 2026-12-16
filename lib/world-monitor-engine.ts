    phase2Enc: '2. Chiếu Hình Học (Q-Clock & π)',
    phase3Enc: '3. Thực Tế Hạ Tầng Xác Thực',
    liveNow: 'Trực tiếp',
    realtime: 'Tức thời',
    symStatic: 'Mốc biểu tượng',
    ongoing: 'Liên tục',
    encEarlyWarning: 'Không coi nút bản đồ biểu tượng là bằng chứng độc lập nếu thiếu dữ liệu USGS, CISA hoặc thị trường.',
    sigFilmProtagonists: 'Tổ Giám Sát Địa Không Gian × Nhóm Giải Mã Cloud',
    encFilmProtagonists: 'Chuyên Gia Ký Hiệu × Kiến Trúc Sư Mạng',
    decodePrefix: 'Giải mã',
    signalPrefix: 'Tín hiệu',
    nearDistanceNote: 'Khoảng cách trắc địa tới nút mã hóa gần nhất:',
  },
};

/**
 * Only expose record links on the official HTTPS provider hosts used by the
 * live map adapters. A generic public hostname is not sufficient provenance.
 */
const SOURCE_EVIDENCE_HOSTS = new Set([
  'earthquake.usgs.gov',
  'seismicportal.eu',
  'www.seismicportal.eu',
  'eonet.gsfc.nasa.gov',
  'gdacs.org',
  'www.gdacs.org',
]);

export function normalizeSourceEvidenceUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 2048) return null;
  try {
    const parsed = new URL(value.trim());
    const hostname = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== 'https:' ||
      parsed.port.length > 0 ||
      parsed.username.length > 0 ||
      parsed.password.length > 0 ||
      !SOURCE_EVIDENCE_HOSTS.has(hostname)
    ) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}