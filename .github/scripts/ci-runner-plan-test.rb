require "minitest/autorun"
require_relative "ci-runner-plan"

class RunnerPlanTest < Minitest::Test
  def plan(usage, frontend = 2, maximum = 5)
    runner_plan(frontend: frontend, limit: 20, maximum: maximum) { [135, usage] }
  end

  def test_allocates_contiguous_shards_and_reports_parallel_demand
    { 0 => 5, 14 => 4, 16 => 2, 18 => 1, 20 => 1, 22 => 1 }.each do |occupied, expected|
      shards, summary = plan(occupied)
      assert_equal (1..expected).to_a, shards
      assert_includes summary, "**#{expected + 2}대**"
    end
  end

  def test_uses_the_frontend_matrix_and_configured_backend_ceiling
    workflow = YAML.load_file(File.expand_path("../workflows/ci.yml", __dir__))
    checks = workflow.fetch("jobs").fetch("frontend").fetch("strategy").fetch("matrix").fetch("check")
    checks << "Additional check"
    count = frontend_runner_count(workflow)
    assert_equal checks.size, count
    shards, summary = plan(0, count, 6)
    assert_equal (1..6).to_a, shards
    assert_includes summary, "**#{6 + count}대**"
  end

  def test_incomplete_snapshot_and_timeout_use_one_shard
    [PublicRunnerUsage::Unavailable, Timeout::Error].each do |failure|
      shards, summary = runner_plan(frontend: 2, limit: 20, maximum: 5) { raise failure }
      assert_equal [1], shards
      assert_includes summary, "조회 실패"
      assert_includes summary, "**3대**"
    end
  end

  def test_counts_only_running_hosted_jobs_in_other_runs_of_public_repositories
    api = PublicRunnerUsage.new("example", "")
    fixtures = {
      "/orgs/example" => { "public_repos" => 2 },
      "/orgs/example/repos?type=public&per_page=100&page=1" =>
        %w[one two].map.with_index { |name, i| { "name" => name, "id" => i, "visibility" => "public" } } +
        [{ "name" => "private", "id" => 3, "visibility" => "private" }],
      "/repos/example/one/actions/runs?status=in_progress&per_page=100&page=1" =>
        { "workflow_runs" => [{ "id" => 10 }, { "id" => 20 }], "total_count" => 2 },
      "/repos/example/two/actions/runs?status=in_progress&per_page=100&page=1" =>
        { "workflow_runs" => [], "total_count" => 0 }
    }
    labels = [["ubuntu-latest"], ["self-hosted", "ubuntu-latest"], ["jarihana-dev"],
              ["macos-15"], ["windows-2025"], ["ubuntu-24.04-arm"]]
    jobs = labels.map.with_index do |names, i|
      { "id" => i, "status" => %w[in_progress in_progress in_progress queued completed in_progress][i], "labels" => names }
    end
    fixtures["/repos/example/one/actions/runs/20/jobs?per_page=100&page=1"] = { "jobs" => jobs }
    api.define_singleton_method(:get) { |path| fixtures.fetch(path) }
    assert_equal [2, 2], api.snapshot(10)
    fixtures["/orgs/example"]["public_repos"] = 3
    assert_raises(PublicRunnerUsage::Unavailable) { api.snapshot(10) }
  end

  def test_follows_all_pages_and_counts_each_job_once
    api = PublicRunnerUsage.new("example", "")
    api.define_singleton_method(:get) do |path|
      ids = path.end_with?("page=1") ? (1..100) : (100..101)
      { "jobs" => ids.map { |id| { "id" => id } } }
    end
    assert_equal 101, api.list("/jobs", "jobs").size
  end
end
