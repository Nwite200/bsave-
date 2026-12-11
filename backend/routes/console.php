<?php

use Illuminate\Support\Facades\Schedule;

Schedule::command('reminders:dispatch')->dailyAt('08:00')->timezone('Africa/Lagos');
Schedule::command('loans:refresh-statuses')->dailyAt('00:15')->timezone('Africa/Lagos');
Schedule::command('vip:payouts')->dailyAt('06:10')->timezone('Africa/Lagos');
Schedule::command('alatpay:sync')->everyFiveMinutes()->withoutOverlapping()->timezone('Africa/Lagos');
