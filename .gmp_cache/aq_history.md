# Return a 30-day history for the air quality index for a specified geographic location

## Overview

The Air Quality API `history:lookup` endpoint provides historical hourly air
quality information for a specific geographic location over a given time range,
up to a maximum of 30 days in the past. By default, the response includes the
Universal AQI (UAQI) with basic air quality information, which can be customized
using additional request parameters.

## Endpoint

Send an HTTP `POST` request to the following URL:

```
https://airquality.googleapis.com/v1/history:lookup?key=YOUR_API_KEY
```

### Required Headers

Include the content type and the usage attribution header in your request:

*   `Content-Type: application/json`
*   `X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1`

## Request Parameters

Include your request options in the JSON request body:

*   **`location`** *(Required)*: An object specifying the `latitude` and
    `longitude` of the target geographic coordinates.
*   **Time Specification** *(Required - choose one of the following)*:
    *   **`dateTime`**: A single timestamp (RFC 3339 format, e.g.,
        `"2023-06-26T15:01:23Z"`) within the past 30 days to retrieve a single
        hour's data.
    *   **`hours`**: An integer specifying the number of hours back from the
        current time (up to 720 hours / 30 days).
    *   **`period`**: An object containing `startTime` and `endTime` timestamps
        (within the past 30 days) defining a specific time range.
*   **`pageSize`** *(Optional)*: The maximum number of hourly records to return
    per page.
*   **`pageToken`** *(Optional)*: A token received from a previous response's
    `nextPageToken` field to retrieve the subsequent page of results.

--------------------------------------------------------------------------------

## Implementation Examples

### 1. Request a Single Hour of History

To get the air quality history for a specific past hour, pass the `dateTime` and
`location` in the request body:

```bash
curl -X POST -d '{
  "dateTime": "2023-06-26T15:01:23Z",
  "location": {
    "latitude": 37.419734,
    "longitude": -122.0827784
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
'https://airquality.googleapis.com/v1/history:lookup?key=YOUR_API_KEY'
```

#### Single Hour Response

```json
{
    "hoursInfo": [
        {
            "dateTime": "2023-06-26T15:00:00Z",
            "indexes": [
                {
                    "code": "uaqi",
                    "displayName": "Universal AQI",
                    "aqi": 73,
                    "aqiDisplay": "73",
                    "color": {
                        "red": 118,
                        "green": 202,
                        "blue": 51,
                        "alpha": 255
                    },
                    "category": "Good air quality",
                    "dominantPollutant": "pm10"
                }
            ]
        }
    ],
    "regionCode": "us"
}
```

> **Note:** If a `color` channel value is `0`, that field is omitted from the
> response.

--------------------------------------------------------------------------------

### 2. Request a Time Range (Multiple Hours)

You can request multiple hourly records by specifying either the `hours` count
or a `period` object (`startTime` and `endTime`). Results are ordered with the
most recent hours returned first.

#### Option A: Using `hours` (e.g., 30 days / 720 hours or a smaller window)

```bash
curl -X POST -d '{
  "hours": 4,
  "pageSize": 2,
  "pageToken": "",
  "location": {
    "latitude": 37.419734,
    "longitude": -122.0827784
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
'https://airquality.googleapis.com/v1/history:lookup?key=YOUR_API_KEY'
```

#### Option B: Using `period` (`startTime` and `endTime`)

```bash
curl -X POST -d '{
  "period": {
      "startTime": "2023-06-15T08:00:00Z",
      "endTime": "2023-06-15T12:00:00Z"
  },
  "pageSize": 2,
  "pageToken": "",
  "location": {
    "latitude": 37.419734,
    "longitude": -122.0827784
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
'https://airquality.googleapis.com/v1/history:lookup?key=YOUR_API_KEY'
```

#### Time Range Response (Paginated)

```json
{
    "hoursInfo": [
        {
            "dateTime": "2023-06-15T11:00:00Z",
            "indexes": [
                {
                    "code": "uaqi",
                    "displayName": "Universal AQI",
                    "aqi": 83,
                    "aqiDisplay": "83",
                    "color": {
                        "red": 74,
                        "green": 185,
                        "blue": 54,
                        "alpha": 255
                    },
                    "category": "Excellent air quality",
                    "dominantPollutant": "o3"
                }
            ]
        },
        {
            "dateTime": "2023-06-15T10:00:00Z",
            "indexes": [
                {
                    "code": "uaqi",
                    "displayName": "Universal AQI",
                    "aqi": 89,
                    "aqiDisplay": "89",
                    "color": {
                        "red": 48,
                        "green": 175,
                        "blue": 55,
                        "alpha": 255
                    },
                    "category": "Excellent air quality",
                    "dominantPollutant": "o3"
                }
            ]
        }
    ],
    "regionCode": "us",
    "nextPageToken": "ChYaEgl3gv3XubVCQBEsNMY9TTdUMTE6MDA6MDA"
}
```

--------------------------------------------------------------------------------

### 3. Retrieving Subsequent Pages

When requesting a large range (such as a full 30-day history), the response will
be paginated and include a `nextPageToken`. To retrieve the next page of
results, send another request with `pageToken` set to the `nextPageToken` value.

> **Important:** All other request parameters (`hours`/`period`, `pageSize`,
> `location`, etc.) must strictly match the original request that generated the
> token.

```bash
curl -X POST -d '{
  "hours": 4,
  "pageSize": 2,
  "pageToken": "ChYaEgl3gv3XubVCQBEsNMY9TTdUMTE6MDA6MDA",
  "location": {
    "latitude": 37.419734,
    "longitude": -122.0827784
  }
}' \
-H 'Content-Type: application/json' \
-H 'X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1' \
'https://airquality.googleapis.com/v1/history:lookup?key=YOUR_API_KEY'
```

### JavaScript (`fetch`) Example

```javascript
async function getAirQualityHistory(apiKey, latitude, longitude, hours = 720) {
  const url = `https://airquality.googleapis.com/v1/history:lookup?key=${apiKey}`;

  const payload = {
    hours: hours, // Up to 720 hours (30 days)
    pageSize: 100,
    location: {
      latitude: latitude,
      longitude: longitude
    }
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Maps-Solution-ID': 'gmp_git_agentskills_v1'
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();
  return data;
}
```
