<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AnalyticsTest extends TestCase
{
    use RefreshDatabase;

    private function adminToken(): string
    {
        $admin = User::factory()->create(['is_admin' => true]);

        return $admin->createToken('phpunit', ['admin'])->plainTextToken;
    }

    public function test_collect_is_forwarded_to_the_business_service(): void
    {
        Http::fake(['business.test/*' => Http::response(null, 204)]);

        $body = ['visit_id' => str_repeat('a', 32), 'type' => 'pageview', 'path' => '/catalogo'];
        $this->postJson('/api/v1/analytics/collect', $body)->assertNoContent();

        Http::assertSent(fn (Request $request) => $request->method() === 'POST'
            && str_ends_with($request->url(), '/analytics/collect')
            && $request['path'] === '/catalogo'
            && $request->hasHeader('X-Internal-Token'));
    }

    public function test_collect_has_its_own_rate_limit(): void
    {
        Http::fake(['business.test/*' => Http::response(null, 204)]);
        $body = ['visit_id' => str_repeat('a', 32), 'type' => 'ping'];

        for ($i = 0; $i < 120; $i++) {
            $this->postJson('/api/v1/analytics/collect', $body)->assertNoContent();
        }

        $this->postJson('/api/v1/analytics/collect', $body)->assertTooManyRequests();
        // Browsing the catalog keeps its own allowance.
        Http::fake(['*' => Http::response(['items' => []], 200)]);
        $this->getJson('/api/v1/catalog/categories')->assertOk();
    }

    public function test_admin_analytics_joins_visits_with_orders(): void
    {
        Http::fake([
            'business.test/analytics/summary*' => Http::response(['visits' => 40, 'pageviews' => 90], 200),
            'orders.test/metrics*' => Http::response(['orders_in_range' => 3], 200),
        ]);

        $this->withToken($this->adminToken())->getJson('/api/admin/analytics?days=7')
            ->assertOk()
            ->assertJsonPath('visits', 40)
            ->assertJsonPath('pageviews', 90)
            ->assertJsonPath('orders', 3)
            ->assertJsonPath('order_rate', 0.075)
            ->assertJsonPath('errors', []);

        Http::assertSent(fn (Request $request) => str_contains($request->url(), 'analytics/summary?days=7'));
        Http::assertSent(fn (Request $request) => str_contains($request->url(), 'metrics?days=7'));
    }

    public function test_admin_analytics_keeps_visits_when_orders_are_down(): void
    {
        Http::fake([
            'business.test/*' => Http::response(['visits' => 0], 200),
            'orders.test/*' => Http::response(['error' => 'boom'], 500),
        ]);

        $this->withToken($this->adminToken())->getJson('/api/admin/analytics')
            ->assertOk()
            ->assertJsonPath('visits', 0)
            ->assertJsonPath('orders', null)
            ->assertJsonPath('order_rate', null)
            ->assertJsonPath('errors', ['orders']);
    }

    public function test_admin_analytics_fails_without_the_business_service(): void
    {
        Http::fake(['*' => Http::response(['error' => 'boom'], 500)]);

        $this->withToken($this->adminToken())->getJson('/api/admin/analytics')->assertStatus(503);
    }

    public function test_admin_analytics_requires_an_admin_and_a_valid_period(): void
    {
        $this->getJson('/api/admin/analytics')->assertUnauthorized();
        $this->withToken($this->adminToken())->getJson('/api/admin/analytics?days=3')->assertUnprocessable();
    }
}
