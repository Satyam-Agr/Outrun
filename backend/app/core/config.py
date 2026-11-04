from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    Application configuration with environment variable overrides.
    """
    PROJECT_NAME: str = "RUNS // Urban GPS Manhunt Server"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    
    # Server Binding
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    
    # CORS Origins (Allow web client, mobile capacitor dev, local IPs)
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:3500",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3500",
        "http://127.0.0.1:5173",
        "capacitor://localhost",
        "ionic://localhost",
        "http://localhost",
        "*"
    ]
    
    # In-Memory Management & Cleanup Thresholds
    SESSION_TTL_SECONDS: int = 86400        # 24 hours of inactivity
    ROOM_EMPTY_TTL_SECONDS: int = 300       # 5 minutes if all players leave
    ROOM_GAMEOVER_TTL_SECONDS: int = 600    # 10 minutes after match finishes
    PRUNING_INTERVAL_SECONDS: int = 60      # Garbage collection loop runs every 60s
    MAX_POSITION_HISTORY: int = 5           # Keep only 5 latest coords per player (saves RAM)
    
    # Core Game Mechanics
    DEFAULT_BURST_SECONDS: int = 4
    DEFAULT_SILENT_SECONDS: int = 25
    DEFAULT_ZONE_RADIUS_METERS: float = 500.0
    MIN_ZONE_RADIUS_METERS: float = 100.0
    TAG_PROXIMITY_METERS: float = 10.0      # Catch distance limit
    ALERT_PROXIMITY_METERS: float = 55.0    # Warning distance
    MAX_SPRINT_SPEED_MS: float = 13.5       # Kinetic filter: ~48.6 km/h max human sprint
    ACCURACY_CEILING_MAX: float = 25.0      # Discard GPS samples with accuracy > 25m
    OUT_OF_BOUNDS_GRACE_SECONDS: int = 30   # Grace period before permanent radar exposure
    
    # Auth Security Secret
    SECRET_KEY: str = "runs-inmemory-secret-key-change-in-production"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True
    )


settings = Settings()
