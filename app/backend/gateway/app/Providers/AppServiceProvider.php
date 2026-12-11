<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Per-minute limits for each public surface (design.md section 5).
     *
     * Named limiters keep one counter per limiter and client IP. The anonymous
     * `throttle:N,1` form shares a single counter per IP across every route, so
     * browsing the catalog would use up the checkout allowance.
     */
    public const LIMITS = [
        'public-read' => 120,
        'contact' => 5,
        'cart' => 60,
        'checkout' => 10,
        'tracking' => 30,
        'register' => 5,
        'customer-login' => 5,
        // The cart asks for the discount again after every change.
        'coupon' => 60,
        // Same for the delivery rate, which also changes with the city.
        'shipping' => 60,
        'coupon-email' => 5,
        'advisor' => 15,
        // A visible tab pings every 15 s plus page views and clicks.
        'analytics' => 120,
        'admin-login' => 5,
        'admin-password' => 5,
    ];

    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        foreach (self::LIMITS as $name => $perMinute) {
            RateLimiter::for($name, fn (Request $request) => Limit::perMinute($perMinute)->by($name.'|'.$request->ip()));
        }
    }
}
