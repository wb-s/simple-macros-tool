from __future__ import annotations
import json
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

DEFAULTS = {
    "portfolio_metrics": {
        "plan_key": "free",
        "status": "active",
        "features": {
            "metrics_basic": True,
            "metrics_advanced": False,
            "export_csv": False,
            "saved_profiles": False,
            "admin_access": False,
            "security_stats": False,
        },
        "limits": {
            "max_rows": 5000,
            "requests_per_min": 60,
        },
    },
    "yield_curve_3d": {
        "plan_key": "free",
        "status": "active",
        "features": {
            "metrics_basic": True,
            "metrics_advanced": False,
            "export_csv": False,
            "saved_profiles": False,
            "admin_access": False,
            "security_stats": False,
        },
        "limits": {
            "max_rows": 5000,
            "requests_per_min": 60,
        },
    },
    "yield_curve_app": {
        "plan_key": "free",
        "status": "active",
        "features": {
            "metrics_basic": True,
            "metrics_advanced": False,
            "export_csv": False,
            "saved_profiles": False,
            "admin_access": False,
            "security_stats": False,
        },
        "limits": {
            "max_rows": 5000,
            "requests_per_min": 60,
        },
    },
}


async def get_entitlements_for_user(
    db: AsyncSession, user_id: str, app_key: str
) -> dict:
    # DB lookup
    q = text("""
        select
          a.app_key as app_key,
          coalesce(p.plan_key, 'free') as plan_key,
          ue.status as status,
          ue.features as features,
          ue.limits as limits,
          ue.current_period_end as current_period_end
        from public.user_entitlements ue
        join public.apps a on a.id = ue.app_id
        left join public.plans p on p.id = ue.plan_id
        where ue.user_id = cast(:user_id as uuid)
          and a.app_key = :app_key
        limit 1
    """)
    res = await db.execute(q, {"user_id": user_id, "app_key": app_key})
    row = res.mappings().first()

    if row:
        return {
            "app_key": row["app_key"],
            "plan_key": row["plan_key"],
            "status": row["status"],
            "features": row["features"] or {},
            "limits": row["limits"] or {},
            "current_period_end": row["current_period_end"].isoformat() if row["current_period_end"] else None,
        }

    # Fallback: defaults (no DB row yet)
    d = DEFAULTS.get(app_key)
    if not d:
        # unknown app_key: fail closed with valid schema
        return {
            "app_key": app_key,
            "plan_key": "free",
            "status": "inactive",
            "features": {
                "metrics_basic": False,
                "metrics_advanced": False,
                "export_csv": False,
                "saved_profiles": False,
                "admin_access": False,
                "security_stats": False,
            },
            "limits": {
                "max_rows": 0,
                "requests_per_min": 10
            },
            "current_period_end": None,
        }

    # Auto-provision: create user_entitlement row for first-time users
    await db.execute(
        text("""
        insert into public.user_entitlements (
            user_id, app_id, plan_id, features, limits, status
        )
        select
            cast(:user_id as uuid),
            a.id,
            p.id,
            cast(:features as jsonb),
            cast(:limits as jsonb),
            :status
        from public.apps a
        left join public.plans p
          on p.app_id = a.id and p.plan_key = :plan_key
        where a.app_key = :app_key
        on conflict do nothing
        """),
        {
            "user_id": user_id,
            "app_key": app_key,
            "plan_key": d["plan_key"],
            "features": json.dumps(d["features"]),
            "limits": json.dumps(d["limits"]),
            "status": d["status"],
        }
    )
    await db.commit()

    return {"app_key": app_key, **d, "current_period_end": None}
