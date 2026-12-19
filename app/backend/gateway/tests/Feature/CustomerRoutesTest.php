<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class CustomerRoutesTest extends TestCase
{
    use RefreshDatabase;

    public function test_register_is_public_and_throttled(): void
    {
        Http::fake(['orders.test/customers/register' => Http::response(['message' => 'ok'], 200)]);

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/customers/register', ['name' => 'Ana'])->assertOk();
        }
        $this->postJson('/api/v1/customers/register', ['name' => 'Ana'])->assertTooManyRequests();
    }

    public function test_coupon_check_is_proxied(): void
    {
        Http::fake(['orders.test/coupons/check' => Http::response(['discount' => 9000], 200)]);

        $this->postJson('/api/v1/coupons/check', ['code' => 'X'])->assertOk()->assertJsonPath('discount', 9000);
    }

    public function test_customer_login_is_throttled(): void
    {
        Http::fake(['orders.test/customers/login' => Http::response(['error' => 'No'], 401)]);

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/customers/login', [])->assertUnauthorized();
        }
        $this->postJson('/api/v1/customers/login', [])->assertTooManyRequests();
    }

    public function test_customer_token_reaches_the_orders_service(): void
    {
        Http::fake([
            'orders.test/customers/me' => Http::response(['name' => 'Ana'], 200),
            'orders.test/customers/logout' => Http::response('', 204),
            'orders.test/orders' => Http::response([], 201),
        ]);
        $headers = ['X-Customer-Token' => 'abc'];

        $this->getJson('/api/v1/customers/me', $headers)->assertOk();
        $this->postJson('/api/v1/orders', [], $headers)->assertCreated();
        $this->postJson('/api/v1/customers/logout', [], $headers)->assertNoContent();
        Http::assertSentCount(3);
        Http::assertNotSent(fn ($request) => ! $request->hasHeader('X-Customer-Token', 'abc'));
    }

    public function test_customer_list_and_sms_resend_are_admin_only(): void
    {
        Http::fake();

        $this->getJson('/api/admin/customers')->assertUnauthorized();
        $this->postJson('/api/admin/notifications/SI-000002/resend')->assertUnauthorized();
        Http::assertNothingSent();
    }

    public function test_admin_can_resend_an_order_sms(): void
    {
        Http::fake(['notifications.test/orders/SI-000002/resend' => Http::response([['status' => 'sent']], 200)]);
        $admin = User::factory()->create(['is_admin' => true]);

        $this->withToken($admin->createToken('phpunit', ['admin'])->plainTextToken)
            ->postJson('/api/admin/notifications/SI-000002/resend')
            ->assertOk()
            ->assertJsonPath('0.status', 'sent');
    }
}
