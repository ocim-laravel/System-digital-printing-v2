import { Trash2 } from 'lucide-react';
import type { AdvertisingDocPhoto } from '../../lib/types';

interface PhotoGridProps {
  photos: AdvertisingDocPhoto[];
  alt: string;
  canDelete: boolean;
  onDelete: (photo: AdvertisingDocPhoto) => void;
  style?: React.CSSProperties;
}

// Grid dokumentasi foto advertising (before/after/pin). Dipakai berulang agar markup seragam.
export default function PhotoGrid({ photos, alt, canDelete, onDelete, style }: PhotoGridProps) {
  if (!photos.length) return null;
  return (
    <div className="adv-photo-grid" style={style}>
      {photos.map((photo) => (
        <div className="adv-photo-card" key={photo.id}>
          <img src={photo.data_url} alt={photo.caption || alt} />
          <div className="adv-photo-meta">
            <div>
              <span className="small">{photo.caption || alt}</span>
              <small className="muted" style={{ display: 'block' }}>{photo.uploaded_by}</small>
            </div>
            {canDelete && (
              <button
                type="button"
                className="icon-btn danger"
                title="Hapus foto"
                onClick={() => onDelete(photo)}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
