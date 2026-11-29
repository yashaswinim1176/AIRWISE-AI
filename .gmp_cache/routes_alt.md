# Specify Shorter Distance or Alternative Routing for a Routes Request

This capability allows you to request routes optimized for a shorter travel
distance across the entire trip alongside the default ETA-optimized route using
the Routes API (`computeRoutes`).

A shorter distance route prioritizes minimizing total travel distance over
driving comfort or speed (for example, preferring local roads over highways),
while still avoiding illegal maneuvers.

## Prerequisites

-   An active Google Cloud project with the **Routes API** enabled.
-   A valid API key with permissions to call the Routes API.
-   Basic familiarity with constructing a standard `computeRoutes` POST request.

## Request Requirements & Constraints

To request a shorter distance route, your `computeRoutes` request **must**
adhere to the following rules. Violating any of these criteria will cause the
API to return an error:

1.  **Travel Mode (`travelMode`)**: Must be set to `DRIVE`, `BICYCLE`, or
    `TWO_WHEELER`.
2.  **Reference Routes (`requestedReferenceRoutes`)**: Include
    `"SHORTER_DISTANCE"` in the array. You can also combine it with other
    reference routes like `"FUEL_EFFICIENT"`.
3.  **Response Field Mask (`X-Goog-FieldMask`)**: You must include the following
    fields in your header to identify and use the returned routes:
    -   `routes.routeLabels`: Identifies each route in the response (e.g.,
        `DEFAULT_ROUTE`, `SHORTER_DISTANCE`, `DEFAULT_ROUTE_ALTERNATE`, or
        `FUEL_EFFICIENT`).
    -   `routes.routeToken`: A token that can be passed to the Navigation SDK to
        retrieve the custom route.
    -   *(Optional)* `routes.distanceMeters` and `routes.duration` to compare
        the metrics between the default route and the shorter distance route.
4.  **Prohibited Parameters**:
    -   **Do NOT** include any `via` intermediate waypoints (`"via": true`).
    -   **Do NOT** include the `optimizeWaypointOrder` parameter
        (`"optimizeWaypointOrder": true`).

--------------------------------------------------------------------------------

## Implementation Examples

### 1. Request a Shorter Distance Route

The following example requests a driving route and specifies `SHORTER_DISTANCE`
in the `requestedReferenceRoutes` array.

```bash
curl -X POST 'https://routes.googleapis.com/directions/v2:computeRoutes' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Api-Key: YOUR_API_KEY' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
-H 'X-Goog-FieldMask: routes.distanceMeters,routes.duration,routes.routeLabels,routes.routeToken' \
-d '{
  "origin": {
    "location": {
      "latLng": {
        "latitude": 41.76904801292959,
        "longitude": -72.67374935684933
      }
    }
  },
  "destination": {
    "location": {
      "latLng": {
        "latitude": 41.823042361105024,
        "longitude": -71.40933143059424
      }
    }
  },
  "travelMode": "DRIVE",
  "routingPreference": "TRAFFIC_AWARE",
  "requestedReferenceRoutes": [
    "SHORTER_DISTANCE"
  ]
}'
```

#### Example Response

The service returns both the `DEFAULT_ROUTE` (optimized for ETA) and the
`SHORTER_DISTANCE` route.

```json
{
  "routes": [
    {
      "distanceMeters": 138943,
      "duration": "5373s",
      "routeToken": "CrsCCs4BMssBGq8BCkECFg9eN0MowaEI3Y4KqMEhzOTe-Qi3947kBsb8koUBkvX0oAKJ_b1S4uPoUvzzAYfXA92t_RXyw98Up6qKAaRaABIsNBjodKMdkMYAPMLMIajCwj-zsIxpgyBxOLYjdBBeKgkO3tFDDrj4YgZB5bMaFQAATME12CCCA9MEF-kO2wL_____DyoLHgAOAHN3DggAQQEyBAUBAQM9VDgqPkV88FI_SNO81oLq4JnjYyIXcklWWFo2cjhDZmltdk9NUDQ3aU1nUU0QBRpPCk0KGAoNCgIIAREAAAAAAIBmQBF56SYxqDm4QBISCAAQAxAGEBMQEhgCQgQaAggFIhsKF3JJVlhaLWFOQnZpbXZPTVA0N2lNZ1FNcAEoASIVAACBmRY1BjeCiUQewJGTrQ3DuHRp",
      "routeLabels": [
        "DEFAULT_ROUTE"
      ]
    },
    {
      "distanceMeters": 112610,
      "duration": "7165s",
      "routeToken": "CqgCCrsBMrgBGpwBCjYCFg1SN0MowaEI3Y4KjfqjF6Ls9BXc-QGiqCOpu7FDtfCXxSG2zLOGI_r4uQGc-we_nQ7MLAASLDQY6HSjHZDGg26EAFrPI5Q3NxvGA4ELazy3sLYqno_9eAFD2KxlCqAGQeWzGg4AAMQDGwyiAqwwKQggJCoLHgBsCQ8Acm0XWWcyAgQGPVQ4Kj5FfPBSP0jikPWC95WdhIwBIhdySVZYWjZHR0RiTzV2T01QOUpiQXlBTRAFGk8KTQoYCg0KAggCEQAAAAAAAFlAEU5iEFh5af1AEhIIABADEAYQExASGAJCBBoCCAUiGwoXcklWWFo3S09Cck81dk9NUDlKYkF5QU1wASgCIhUAAIGZFlj_CmMgGE6KGZcsE-tEywM",
      "routeLabels": [
        "SHORTER_DISTANCE"
      ]
    }
  ]
}
```

--------------------------------------------------------------------------------

### 2. Combine Shorter Distance and Fuel-Efficient Routes

You can request both `SHORTER_DISTANCE` and `FUEL_EFFICIENT` reference routes in
the same call. Note that `FUEL_EFFICIENT` requires `routingPreference` to be set
to `TRAFFIC_AWARE_OPTIMAL`.

```bash
curl -X POST 'https://routes.googleapis.com/directions/v2:computeRoutes' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Api-Key: YOUR_API_KEY' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
-H 'X-Goog-FieldMask: routes.distanceMeters,routes.duration,routes.routeLabels,routes.routeToken' \
-d '{
  "origin": {
    "location": {
      "latLng": {
        "latitude": 41.76904801292959,
        "longitude": -72.67374935684933
      }
    }
  },
  "destination": {
    "location": {
      "latLng": {
        "latitude": 41.823042361105024,
        "longitude": -71.40933143059424
      }
    }
  },
  "travelMode": "DRIVE",
  "routingPreference": "TRAFFIC_AWARE_OPTIMAL",
  "requestedReferenceRoutes": [
    "SHORTER_DISTANCE",
    "FUEL_EFFICIENT"
  ]
}'
```

#### Example Response (Combined Labels)

If the shorter distance route and the most fuel-efficient route happen to be
identical, the API returns a single route object for them containing both labels
in the `routeLabels` array.

```json
{
  "routes": [
    {
      "distanceMeters": 138943,
      "duration": "5375s",
      "routeToken": "Cr8CCs4BMssBGq8BCkECFg9eN0MowaEI3Y4KqMEhzOTe-Qi3947kBsb8koUBkvX0oAKJ_b1S4uPoUvzzAYfXA92t_RXyw98Up6qKAaRaABIsNBjodKMdkMYAPMLMIajCwj-zsIxpgyBxOLYjdBBeKgkO3tFDDrj4YgZB5bMaFQAATME12CCCA9MEF-kO2wL_____DyoLHgAOAHN3DggAQQEyBAUBAQM9VDgqPkV88FI_SNO81oLq4JnjYyIXS1laWFo4T19JcWVCM2ZFUDFMbms4UXcQBRpTClEKGAoNCgIIAREAAAAAAIBmQBFOYhBYGTy4QBIWCAAQAxAGEBMQEhgCQgQaAggFSgIIASIbChdLWVpYWjlpV0g2ZUIzZkVQMUxuazhRd3ABKAEiFQAAgZkW4Df4cspNNJZWlMZuUUxLPQ",
      "routeLabels": [
        "DEFAULT_ROUTE"
      ]
    },
    {
      "distanceMeters": 112610,
      "duration": "7156s",
      "routeToken": "CqwCCrsBMrgBGpwBCjYCFg1SN0MowaEI3Y4KjfqjF6Ls9BXc-QGiqCOpu7FDtfCXxSG2zLOGI_r4uQGc-we_nQ7MLAASLDQY6HSjHZDGg26EAFrPI5Q3NxvGA4ELazy3sLYqno_9eAFD2KxlCqAGQeWzGg4AAMQDGwyiAqwwKQggJCoLHgBsCQ8Acm0XWWcyAgQGPVQ4Kj5FfPBSP0jikPWC95WdhIwBIhdLWVpYWi1UNklfT055OVlQczhhcWlRSRAFGlMKUQoYCg0KAggCEQAAAAAAAFlAEU5iEFh5af1AEhYIABADEAYQExASGAJCBBoCCAVKAggBIhsKF0tZWlhaNERXSF9PTnk5WVBzOGFxaVFJcAEoAiIVAACBmRaESp2EJS5nmwiEF8KH15_f",
      "routeLabels": [
        "FUEL_EFFICIENT",
        "SHORTER_DISTANCE"
      ]
    }
  ]
}
```

## Troubleshooting & Notes

-   **400 Bad Request Errors**: Double-check that your request does not contain
    `optimizeWaypointOrder: true` or any intermediate waypoints marked with
    `via: true`, and verify that `routes.routeLabels` and `routes.routeToken`
    are present in the `X-Goog-FieldMask` header.
-   **Experimental Feature**: Shorter distance routing is a pre-GA
    (Experimental) feature. Google Maps Platform does not charge extra for the
    use of experimental features; billing is determined by the standard
    parameters set in your request.
