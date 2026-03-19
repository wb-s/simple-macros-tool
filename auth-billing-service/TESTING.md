# Local Testing Guide

This guide walks you through testing the auth-billing service locally with one of your apps.

## Prerequisites

1. **Python 3.13+** with virtualenv
2. **PostgreSQL** database
3. **Redis** server
4. **Supabase** project (for JWT authentication)

## Setup Steps

### 1. Environment Configuration

Your `.env` file should have these variables:

```bash
# App
ENV=dev
LOG_LEVEL=DEBUG

# Supabase Auth
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_JWT_ISSUER=https://your-project.supabase.co/auth/v1
SUPABASE_JWT_AUD=authenticated  # Optional

# Database
DATABASE_URL=postgresql+asyncpg://user:password@localhost:5432/auth_billing

# Redis
REDIS_URL=redis://localhost:6379/0

# CORS (optional - add your app URLs)
ALLOWED_ORIGINS=["http://localhost:3000","http://localhost:5173"]
```

### 2. Database Setup

Run the migration to create tables:

```bash
# Connect to your PostgreSQL database
psql -U your_user -d auth_billing

# Run the migration
\i app/db/migrations/001_entitlements.sql

# Verify tables were created
\dt public.*
```

You should see:
- `apps` - Application registry
- `plans` - Plan definitions
- `user_entitlements` - User subscription/entitlement data

### 3. Start Dependencies

**Start Redis:**
```bash
redis-server
```

**Verify Redis is running:**
```bash
redis-cli ping
# Should return: PONG
```

### 4. Start the Auth-Billing Service

```bash
# Activate virtual environment
source env/bin/activate

# Install dependencies (if not already done)
pip install -r requirements.txt

# Start the service
uvicorn app.main:app --reload --port 8000
```

You should see:
```
INFO:     Started server process
INFO:     Waiting for application startup.
INFO:     Database connected successfully
INFO:     Redis connected (soft dependency)
INFO:     Application startup complete.
```

### 5. Verify Service Health

```bash
curl http://localhost:8000/health
```

Expected response:
```json
{"status":"ok","service":"auth-billing"}
```

## Testing the Entitlements API

### Option A: Using the Test Client Script

The test client simulates how your frontend app would call the service.

**Step 1: Get a Supabase JWT Token**

From your Supabase-authenticated app (or using Supabase Auth UI):
```javascript
// In your app's browser console
const { data: { session } } = await supabase.auth.getSession()
console.log(session.access_token)
```

Copy the token.

**Step 2: Run the test client**

```bash
# With token as argument
python tests/test_entitlements_client.py --token YOUR_JWT_TOKEN

# Or set as environment variable
export SUPABASE_ACCESS_TOKEN=YOUR_JWT_TOKEN
python tests/test_entitlements_client.py

# Test different app
python tests/test_entitlements_client.py --app-key yield_curve_3d
```

Expected output:
```
🔍 Testing entitlements API at http://localhost:8000
📱 App: portfolio_metrics

1️⃣ Testing health endpoint...
   ✅ Service is healthy: {'status': 'ok', 'service': 'auth-billing'}

2️⃣ Getting entitlements for app 'portfolio_metrics'...
   ✅ Success! Entitlements received:
   📦 Plan: free
   🎯 Status: active
   🎨 Features: {'metrics_basic': True, 'metrics_advanced': False, ...}
   📊 Limits: {'max_rows': 5000, 'requests_per_min': 60}
   📅 Period end: None

3️⃣ Testing cache by calling again...
   ✅ Second request successful (should have been cached)

🎉 All tests passed!
```

### Option B: Using curl

```bash
# Set your token
TOKEN="YOUR_JWT_TOKEN"

# Call the entitlements API
curl -H "Authorization: Bearer $TOKEN" \
     http://localhost:8000/entitlements/portfolio_metrics
```

### Option C: Integrate with Your Frontend App

**React/Next.js Example:**

```javascript
// lib/entitlements.js
export async function getEntitlements(supabaseClient, appKey) {
  const { data: { session } } = await supabaseClient.auth.getSession()

  if (!session) {
    throw new Error('Not authenticated')
  }

  const response = await fetch(
    `http://localhost:8000/entitlements/${appKey}`,
    {
      headers: {
        'Authorization': `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
    }
  )

  if (!response.ok) {
    throw new Error(`Failed to get entitlements: ${response.statusText}`)
  }

  return response.json()
}

// Usage in a component
import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { getEntitlements } from './lib/entitlements'

function App() {
  const [entitlements, setEntitlements] = useState(null)
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

  useEffect(() => {
    async function loadEntitlements() {
      const data = await getEntitlements(supabase, 'portfolio_metrics')
      setEntitlements(data)
    }
    loadEntitlements()
  }, [])

  if (!entitlements) return <div>Loading...</div>

  return (
    <div>
      <h1>Your Plan: {entitlements.plan_key}</h1>
      {entitlements.features.metrics_advanced ? (
        <AdvancedMetrics />
      ) : (
        <BasicMetrics />
      )}
    </div>
  )
}
```

## Verifying Auto-Provisioning

The service now auto-provisions user entitlements on first access.

**Check the database:**

```sql
-- See all user entitlements
SELECT
  ue.user_id,
  a.app_key,
  p.plan_key,
  ue.status,
  ue.features,
  ue.limits,
  ue.created_at
FROM user_entitlements ue
JOIN apps a ON a.id = ue.app_id
LEFT JOIN plans p ON p.id = ue.plan_id;
```

After your first API call, you should see a new row for your user_id with the default "free" plan.

**Check the Redis cache:**

```bash
# List all cached keys
redis-cli KEYS '*'

# View a specific cache entry
redis-cli GET "entitlements:YOUR_USER_ID:portfolio_metrics"
```

## Troubleshooting

### "Missing Authorization header"
- Make sure you're sending `Authorization: Bearer <token>` header
- Verify your token is not expired (Supabase tokens expire after 1 hour by default)

### "Invalid or expired authentication token"
- Get a fresh token from your Supabase auth session
- Verify SUPABASE_URL in .env matches your actual Supabase project

### "Could not connect to database"
- Check DATABASE_URL in .env
- Verify PostgreSQL is running: `pg_isready`
- Ensure migrations have been applied

### "Redis connection failed"
- Check REDIS_URL in .env
- Verify Redis is running: `redis-cli ping`
- Service will still work without Redis (just without caching)

### CORS errors in browser
- Add your app's URL to ALLOWED_ORIGINS in .env
- Restart the auth-billing service

## Next Steps

1. **Test with different users** - Sign in different Supabase users and verify each gets their own entitlements
2. **Update entitlements** - Manually update a user's plan in the database and verify it reflects in the API
3. **Test rate limiting** - Make 61+ requests in a minute and verify rate limiting kicks in
4. **Monitor logs** - Watch the service logs to see cache hits/misses and database queries

## API Endpoint Reference

### GET /health
Health check endpoint.

**Response:**
```json
{"status": "ok", "service": "auth-billing"}
```

### GET /entitlements/{app_key}
Get entitlements for the authenticated user.

**Headers:**
- `Authorization: Bearer <supabase_jwt_token>` (required)

**Path Parameters:**
- `app_key` - Application identifier (e.g., `portfolio_metrics`, `yield_curve_3d`)

**Response:**
```json
{
  "app_key": "portfolio_metrics",
  "plan_key": "free",
  "status": "active",
  "features": {
    "metrics_basic": true,
    "metrics_advanced": false,
    "export_csv": false,
    "saved_profiles": false
  },
  "limits": {
    "max_rows": 5000,
    "requests_per_min": 60
  },
  "current_period_end": null
}
```

**Rate Limit:** 60 requests per minute per IP

**Auto-provisioning:** On first request, creates a `user_entitlements` row with default "free" plan settings
