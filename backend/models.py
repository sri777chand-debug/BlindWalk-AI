"""SQLAlchemy ORM models for sidewalk hazard persistence."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict

from sqlalchemy import Column, DateTime, Float, Integer, String, Text

from database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Hazard(Base):
    """Represents a reported sidewalk hazard stored in SQLite (`hazards` table)."""

    __tablename__ = "hazards"

    id = Column(Integer, primary_key=True, autoincrement=True)
    hazard_type = Column(String(80), nullable=False, index=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    confidence = Column(Float, nullable=False)
    description = Column(Text, nullable=False, default="")
    # Nullable for legacy rows: no severity/photo was recorded for them.
    severity = Column(String(16), nullable=True)
    photo_filename = Column(String(255), nullable=True)
    reported_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    status = Column(String(32), nullable=False, default="active", index=True)

    def to_dict(self) -> Dict:
        """Serialize hazard record to privacy-safe JSON dictionary."""
        iso_time = (
            self.reported_at.astimezone(timezone.utc).isoformat()
            if self.reported_at is not None
            else None
        )
        return {
            "id": self.id,
            "hazard_type": self.hazard_type,
            "latitude": round(float(self.latitude), 7),
            "longitude": round(float(self.longitude), 7),
            "confidence": round(float(self.confidence), 4),
            "description": self.description or "",
            "severity": self.severity,
            "photo_url": f"/uploads/{self.photo_filename}" if self.photo_filename else None,
            "reported_at": iso_time,
            "status": self.status,
        }

