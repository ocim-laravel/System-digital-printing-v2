import { Trash2 } from 'lucide-react';
import type { AdvertisingDocPhoto } from '../../lib/types';

interface SketchGridProps {
  sketches: AdvertisingDocPhoto[];
  canDelete: boolean;
  onDelete: (sketch: AdvertisingDocPhoto) => void;
}

// Grid sketsa survei: menampilkan label item + caption (berbeda dari PhotoGrid biasa).
export default function SketchGrid({ sketches, canDelete, onDelete }: SketchGridProps) {
  if (!sketches.length) return null;
  return (
    <div className="adv-photo-grid">
      {sketches.map((sketch) => (
        <div className="adv-photo-card" key={sketch.id}>
          <img src={sketch.data_url} alt={sketch.caption || 'Sketsa'} />
          <div className="adv-photo-meta">
            <div style={{ minWidth: 0 }}>
              <span className="small" style={{ display: 'block', fontWeight: 600 }}>{sketch.item_label || 'Sketsa Lokasi'}</span>
              <small className="muted" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {sketch.caption || sketch.uploaded_by}
              </small>
            </div>
            {canDelete && (
              <button
                type="button"
                className="icon-btn danger"
                title="Hapus sketsa"
                onClick={() => onDelete(sketch)}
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
