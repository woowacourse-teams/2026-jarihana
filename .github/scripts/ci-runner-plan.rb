require "json"
require "net/http"
require "timeout"
require "yaml"

class PublicRunnerUsage
  class Unavailable < StandardError; end

  STANDARD_LABEL = /\A(?:(?:ubuntu|windows|macos)-(?:latest|\d+(?:\.\d+)?)(?:-arm(?:64)?|-intel)?|ubuntu-slim)\z/

  def initialize(org, token)
    @org = org
    @headers = { "Authorization" => "Bearer #{token}", "User-Agent" => "jarihana-ci-runner-plan" }
  end

  def get(path)
    uri = URI("https://api.github.com#{path}")
    response = Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: 4, read_timeout: 6) do |http|
      http.get(uri.request_uri, @headers)
    end
    raise Unavailable, "HTTP #{response.code} (#{uri.path})" unless response.is_a?(Net::HTTPSuccess)
    data = JSON.parse(response.body)
    if path == "/orgs/#{@org}" && response["x-ratelimit-remaining"] &&
       response["x-ratelimit-remaining"].to_i < data.fetch("public_repos") + 20
      raise Unavailable, "API quota insufficient for public repository scan"
    end
    data
  end

  def list(path, key = nil)
    items = []
    page = 1
    loop do
      separator = path.include?("?") ? "&" : "?"
      data = get("#{path}#{separator}per_page=100&page=#{page}")
      batch = key ? data.fetch(key) : data
      # GitHub caps filtered workflow run searches at 1,000 results.
      raise Unavailable, "workflow run search truncated" if key == "workflow_runs" && data.fetch("total_count") > 1_000
      items.concat(batch)
      break if batch.length < 100
      page += 1
    end
    items.uniq { |item| item.fetch("id") }
  end

  def occupied_in(repo, current_run)
    base = "/repos/#{@org}/#{repo}/actions/runs"
    list("#{base}?status=in_progress", "workflow_runs").sum do |run|
      next 0 if run.fetch("id") == current_run
      list("#{base}/#{run.fetch('id')}/jobs", "jobs").count do |job|
        labels = job.fetch("labels").map(&:downcase)
        job.fetch("status") == "in_progress" && !labels.include?("self-hosted") &&
          labels.any? { |label| STANDARD_LABEL.match?(label) }
      end
    end
  end

  def snapshot(current_run)
    total = get("/orgs/#{@org}").fetch("public_repos")
    repos = list("/orgs/#{@org}/repos?type=public").select { |repo| repo.fetch("visibility") == "public" }
    raise Unavailable, "public repository list incomplete (#{repos.size}/#{total})" if repos.empty? || repos.size != total

    occupied = 0
    repos.each_slice(6) do |batch|
      threads = []
      begin
        batch.each do |repo|
          threads << Thread.new do
            Thread.current.report_on_exception = false
            occupied_in(repo.fetch("name"), current_run)
          end
        end
        occupied += threads.sum(&:value)
      ensure
        threads.select(&:alive?).each(&:kill).each(&:join)
      end
    end
    [repos.size, occupied]
  end
end

def frontend_runner_count(workflow)
  workflow.fetch("jobs").fetch("frontend").fetch("strategy").fetch("matrix").fetch("check").size
end

def runner_plan(frontend:, limit:, maximum:)
  raise ArgumentError, "Invalid CI runner configuration" unless limit.positive? && (1..256).cover?(maximum)
  begin
    repos, occupied = yield
    free = [0, limit - occupied].max
    backend = (free - frontend).clamp(1, maximum)
    observation = "공개 저장소 #{repos}개에서 다른 실행의 표준 호스팅 러너 #{occupied}대 사용 관측 · 추정 빈자리 #{free}대"
  rescue PublicRunnerUsage::Unavailable, Timeout::Error, SocketError, SystemCallError, IOError, OpenSSL::SSL::SSLError, JSON::ParserError => error
    backend = 1
    observation = "공개 사용량 조회 실패 (#{error.message}) · 백엔드 1대로 전체 테스트 실행"
  end
  [(1..backend).to_a, "#{observation}\n\n백엔드 #{backend}대 + 프론트 #{frontend}대 = 테스트 동시 요청 **#{backend + frontend}대** (조직 기준 #{limit}대)"]
end

if $PROGRAM_NAME == __FILE__
  workflow = YAML.load_file(".github/workflows/ci.yml")
  api = PublicRunnerUsage.new(ENV.fetch("GITHUB_REPOSITORY_OWNER"), ENV.fetch("GITHUB_TOKEN"))
  shards, summary = runner_plan(frontend: frontend_runner_count(workflow), limit: Integer(ENV.fetch("ORG_RUNNER_LIMIT")),
                                maximum: Integer(ENV.fetch("MAX_BACKEND_RUNNERS"))) do
    Timeout.timeout(40) { api.snapshot(Integer(ENV.fetch("GITHUB_RUN_ID"))) }
  end
  puts summary
  File.open(ENV.fetch("GITHUB_OUTPUT"), "a") { |file| file.puts("shards=#{shards.to_json}") }
  File.open(ENV.fetch("GITHUB_STEP_SUMMARY"), "a") { |file| file.puts("## CI 러너 배정\n\n#{summary}") }
end
