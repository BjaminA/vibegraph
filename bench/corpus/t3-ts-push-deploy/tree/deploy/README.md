# deploy

The production manifests for catalogue-api. The platform team applies these
to the production cluster.

- `service.yaml`: the Deployment and its Service: image, replicas, probes,
  resources, and the environment the container starts with.
- `autoscale.yaml`: the HorizontalPodAutoscaler.

`service.yaml` lists every setting `src/config.ts` reads, with the value
production runs with; a setting left out runs with its default.
