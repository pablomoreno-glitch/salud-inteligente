<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ShippingRoutesTest extends TestCase
{
    public function test_quote_is_public_and_proxied(): void
    {
        Http::fake(['orders.test/shipping/quote' => Http::response(['cost' => 6500], 200)]);

        $this->postJson('/api/v1/shipping/quote', ['cart_token' => 'x', 'customer_city' => 'Pasto'])
            ->assertOk()
            ->assertJsonPath('cost', 6500);
        Http::assertSent(fn ($request) => $request['customer_city'] === 'Pasto');
    }

    public function test_cities_are_public_and_proxied(): void
    {
        Http::fake(['orders.test/shipping/cities' => Http::response(['items' => ['Pasto, Nariño']], 200)]);

        $this->getJson('/api/v1/shipping/cities')->assertOk()->assertJsonPath('items.0', 'Pasto, Nariño');
    }
}
