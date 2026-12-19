<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ServiceClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AnalyticsController extends Controller
{
    public function __construct(private readonly ServiceClient $client) {}

    /**
     * Anonymous visit beacons from the storefront. The business service validates the body
     * and stores no IP; the IP is only used here, in the rate limiter.
     */
    public function collect(Request $request): JsonResponse
    {
        return $this->client->forward('POST', config('services.internal.business_url'), 'analytics/collect', body: $request->json()->all());
    }
}
