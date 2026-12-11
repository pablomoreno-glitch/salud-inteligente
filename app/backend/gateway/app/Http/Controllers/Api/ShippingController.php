<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ServiceClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ShippingController extends Controller
{
    public function __construct(private readonly ServiceClient $client) {}

    public function cities(): JsonResponse
    {
        return $this->client->forward('GET', config('services.internal.orders_url'), 'shipping/cities');
    }

    public function quote(Request $request): JsonResponse
    {
        return $this->client->forward('POST', config('services.internal.orders_url'), 'shipping/quote', body: $request->all());
    }
}
