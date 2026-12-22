<script lang="ts" module>
  const PATHS = {
    refresh: 'M20 11a8 8 0 1 0-2.300 6.600M20 5v6h-6',
    settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5',
    back: 'M19 12H5M11 6l-6 6 6 6',
    trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
    star: 'M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8z',
    check: 'M5 12.500l4.500 4.500L19 7.500',
  };
</script>
<script lang="ts">
  let { name, fill = false }: { name: keyof typeof PATHS; fill?: boolean } = $props();
</script>
<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style:fill={fill ? 'currentColor' : undefined}><path d={PATHS[name]} /></svg>
