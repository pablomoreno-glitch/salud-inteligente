<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\Client\Response;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

class AnalyticsController extends Controller
{
    /**
     * Visits from the business service joined with the orders placed in the same period, so
     * the panel can show how many visits turn into orders. Without the business service
     * there is nothing to show (503); without orders the visits still load and `orders` is
     * null and named in errors.
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate(['days' => ['sometimes', 'integer', 'between:7,365']]);
        $days = (int) ($validated['days'] ?? 30);
        $token = (string) config('services.internal.internal_token');
        $businessUrl = config('services.internal.business_url');
        $ordersUrl = config('services.internal.orders_url');

        if (! $businessUrl) {
            return response()->json(['error' => 'Servicio no disponible'], 503);
        }

        $responses = Http::pool(function ($pool) use ($businessUrl, $ordersUrl, $token, $days) {
            $headers = ['X-Internal-Token' => $token, 'Accept' => 'application/json'];
            $requests = [
                $pool->as('visits')->withHeaders($headers)->timeout(10)
                    ->get(rtrim($businessUrl, '/')."/analytics/summary?days={$days}"),
            ];
            if ($ordersUrl) {
                $requests[] = $pool->as('orders')->withHeaders($headers)->timeout(10)
                    ->get(rtrim($ordersUrl, '/')."/metrics?days={$days}");
            }

            return $requests;
        });

        $visits = $responses['visits'] ?? null;
        if (! $visits instanceof Response || ! $visits->successful()) {
            return response()->json(['error' => 'Servicio no disponible'], 503);
        }

        $summary = $visits->json();
        $orders = $responses['orders'] ?? null;
        $ordersCount = $orders instanceof Response && $orders->successful()
            ? (int) ($orders->json('orders_in_range') ?? 0)
            : null;
        $visitCount = (int) ($summary['visits'] ?? 0);

        return response()->json([
            ...$summary,
            'orders' => $ordersCount,
            'order_rate' => $ordersCount !== null && $visitCount > 0 ? round($ordersCount / $visitCount, 3) : null,
            'errors' => $ordersCount === null ? ['orders'] : [],
        ]);
    }
}
