<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SavingsGoalImageTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;

    private User $other;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        Storage::fake('local');
        $this->customer = User::where('email', 'customer@budgets.ng')->firstOrFail();
        $this->other = User::where('email', 'chinedu@example.ng')->firstOrFail();
    }

    public function test_customer_can_add_and_view_property_images(): void
    {
        $goal = Customer::where('user_id', $this->customer->id)->firstOrFail()->savingsGoals()->firstOrFail();

        $response = $this->actingAs($this->customer)->post("/api/customer/savings-goals/{$goal->id}/images", [
            'image' => UploadedFile::fake()->image('property.jpg', 1200, 800),
            'caption' => 'Front view of the land',
        ], ['Accept' => 'application/json']);

        $response->assertCreated()
            ->assertJsonPath('data.images.0.caption', 'Front view of the land')
            ->assertJsonPath('data.images.0.mime_type', 'image/jpeg');

        $imageId = $response->json('data.images.0.id');
        $this->assertDatabaseHas('savings_goal_images', ['id' => $imageId, 'savings_goal_id' => $goal->id]);
        $this->assertNotNull($response->json('data.images.0.url'));

        $download = $this->actingAs($this->customer)->get("/api/customer/savings-goals/{$goal->id}/images/{$imageId}");
        $download->assertOk();
        $this->assertStringStartsWith('image/', (string) $download->headers->get('content-type'));

        $listed = $this->actingAs($this->customer)->getJson("/api/customer/savings-goals/{$goal->id}");
        $listed->assertOk()->assertJsonCount(1, 'data.images');
    }

    public function test_another_customer_cannot_view_or_add_images(): void
    {
        $goal = Customer::where('user_id', $this->customer->id)->firstOrFail()->savingsGoals()->firstOrFail();

        $this->actingAs($this->customer)->post("/api/customer/savings-goals/{$goal->id}/images", [
            'image' => UploadedFile::fake()->image('property.png', 800, 600),
        ], ['Accept' => 'application/json'])->assertCreated();

        $imageId = $goal->images()->firstOrFail()->id;

        $this->actingAs($this->other)
            ->get("/api/customer/savings-goals/{$goal->id}/images/{$imageId}")
            ->assertNotFound();

        $this->actingAs($this->other)->post("/api/customer/savings-goals/{$goal->id}/images", [
            'image' => UploadedFile::fake()->image('intruder.jpg'),
        ], ['Accept' => 'application/json'])->assertNotFound();
    }

    public function test_customer_can_remove_a_property_image(): void
    {
        $goal = Customer::where('user_id', $this->customer->id)->firstOrFail()->savingsGoals()->firstOrFail();
        $image = $goal->images()->create([
            'path' => 'savings-goals/'.$goal->id.'/test.jpg',
            'original_name' => 'test.jpg',
            'mime_type' => 'image/jpeg',
            'size' => 1000,
            'caption' => 'Temporary',
            'sort_order' => 1,
        ]);

        $this->actingAs($this->customer)
            ->deleteJson("/api/customer/savings-goals/{$goal->id}/images/{$image->id}")
            ->assertOk()
            ->assertJsonCount(0, 'data.images');

        $this->assertDatabaseMissing('savings_goal_images', ['id' => $image->id]);
    }
}
