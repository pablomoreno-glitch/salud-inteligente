<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ServiceClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class CustomerController extends Controller
{
    /** These wait for the coupon email to go out. */
    private const EMAIL_TIMEOUT = 40;

    public function __construct(private readonly ServiceClient $client) {}

    public function register(Request $request): JsonResponse
    {
        return $this->send($request, 'POST', 'customers/register', self::EMAIL_TIMEOUT);
    }

    public function login(Request $request): JsonResponse
    {
        return $this->send($request, 'POST', 'customers/login');
    }

    public function logout(Request $request): Response|JsonResponse
    {
        $response = $this->send($request, 'POST', 'customers/logout');

        return $response->getStatusCode() === 204 ? response()->noContent() : $response;
    }

    public function me(Request $request): JsonResponse
    {
        return $this->send($request, 'GET', 'customers/me');
    }

    public function orders(Request $request): JsonResponse
    {
        return $this->send($request, 'GET', 'customers/orders');
    }

    public function resendCoupon(Request $request): JsonResponse
    {
        return $this->send($request, 'POST', 'customers/coupon', self::EMAIL_TIMEOUT);
    }

    public function checkCoupon(Request $request): JsonResponse
    {
        return $this->send($request, 'POST', 'coupons/check');
    }

    private function send(Request $request, string $method, string $path, int $timeout = ServiceClient::DEFAULT_TIMEOUT): JsonResponse
    {
        return $this->client->forward(
            $method,
            config('services.internal.orders_url'),
            $path,
            body: $method === 'GET' ? null : $request->all(),
            timeout: $timeout,
            headers: ServiceClient::customerHeaders($request),
        );
    }
}
