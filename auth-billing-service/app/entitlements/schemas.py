from typing import Optional
from datetime import datetime
from pydantic import BaseModel, Field

class EntitlementFeatures(BaseModel):
    """Features enabled for the user's plan"""
    metrics_basic: bool = Field(description="Basic metrics features enabled")
    metrics_advanced: bool = Field(description="Advanced metrics features enabled")
    export_csv: bool = Field(description="CSV export enabled")
    saved_profiles: bool = Field(description="Saved profiles feature enabled")
    admin_access: bool = Field(default=False, description="Admin access enabled")
    security_stats: bool = Field(default=False, description="Security stats access enabled")

class EntitlementLimits(BaseModel):
    """Usage limits for the user's plan"""
    max_rows: int = Field(description="Maximum number of rows allowed", ge=0)
    requests_per_min: int = Field(description="Rate limit (requests per minute)", ge=0)

class EntitlementResponse(BaseModel):
    """User entitlement information for a specific application"""
    app_key: str = Field(description="Application identifier")
    plan_key: str = Field(description="User's plan level")
    status: str = Field(description="Entitlement status (active/inactive/suspended)")
    features: EntitlementFeatures = Field(description="Enabled features")
    limits: EntitlementLimits = Field(description="Usage limits")
    current_period_end: Optional[datetime] = Field(
        None,
        description="End of current billing period (None for free plans)"
    )

    class Config:
        json_schema_extra = {
            "example": {
                "app_key": "portfolio_metrics",
                "plan_key": "pro",
                "status": "active",
                "features": {
                    "metrics_basic": True,
                    "metrics_advanced": True,
                    "export_csv": True,
                    "saved_profiles": True
                },
                "limits": {
                    "max_rows": 50000,
                    "requests_per_min": 120
                },
                "current_period_end": "2024-02-01T00:00:00Z"
            }
        }
